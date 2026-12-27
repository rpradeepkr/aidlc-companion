import {
  ARCHITECTURE_DOC_TITLE,
  ARCHITECTURE_SECTIONS,
  ArchitectureContract,
  StageData,
  StageId,
  architectureSectionHeading,
  assembleArchitectureDocument,
  buildArchitectureContractPrompt,
  buildArchitectureSectionPrompt,
  isArchitectureSectionEmpty,
  normalizeArchitectureSection,
  parseArchitectureContract,
} from "@aidlc/shared";
import { IAIProvider } from "../ai/types";
import { GenerationConfig, generateWithContinuation, isFatalGenerationError } from "./continuation";
import { log } from "../../logger";

export interface StageGenerationCallbacks {
  /** Raw streamed text (live preview). */
  onChunk: (chunk: string) => void;
  /** Authoritative content so far; replaces the live preview. */
  onSync: (content: string) => void;
  /** Human-readable status. */
  onProgress: (message: string, step?: number, totalSteps?: number) => void;
  /**
   * Optional incremental persistence hook called after every completed section.
   * Ensures completed sections are never lost if a later section fails or times out.
   */
  onCheckpoint?: (contentSoFar: string) => Promise<void> | void;
}

export interface ArchitectureGenerationResult {
  content: string;
  warnings: string[];
  contract?: ArchitectureContract;
}

const MAX_ATTEMPTS_PER_SECTION = 2;
const MAX_CONTRACT_ATTEMPTS = 2;

/**
 * Generates the Architecture document using a Contract-First + Section-by-Section pipeline:
 *
 * 1. Drafts a compact, Zod-validated JSON Architecture Contract locking in tech stack, component IDs,
 *    entities, and API endpoints (falls back gracefully to condensed prior prose if invalid).
 * 2. Generates each of the 8 sections against that single source of truth with its own full output
 *    token budget, automatic continuation on truncation, normalization, validation, and retry.
 * 3. Persists the assembled document incrementally after every section via `onCheckpoint`.
 */
export async function generateArchitectureDocument(
  provider: IAIProvider,
  stages: Record<StageId, StageData>,
  extraInstructions: string | undefined,
  config: GenerationConfig,
  callbacks: StageGenerationCallbacks
): Promise<ArchitectureGenerationResult> {
  const total = ARCHITECTURE_SECTIONS.length;
  const documentSections: string[] = [];
  const contextSections: string[] = []; // only successfully generated sections feed fallback context
  const warnings: string[] = [];
  let firstError: unknown;

  callbacks.onSync(`${ARCHITECTURE_DOC_TITLE}\n\n`);

  // Phase 0: Draft the canonical Architecture Contract (single source of truth).
  let contract: ArchitectureContract | undefined;
  let lastContractError: string | undefined;

  for (let attempt = 1; attempt <= MAX_CONTRACT_ATTEMPTS && !contract; attempt++) {
    try {
      const label =
        attempt === 1
          ? `Architecture 0/${total}: Drafting canonical blueprint contract…`
          : `Architecture 0/${total}: Retrying blueprint contract (${attempt}/${MAX_CONTRACT_ATTEMPTS})…`;
      callbacks.onProgress(label, 0, total);
      log.info(`[Architecture] Contract attempt ${attempt}/${MAX_CONTRACT_ATTEMPTS}`);

      const contractPrompt = buildArchitectureContractPrompt(
        stages,
        extraInstructions,
        lastContractError
      );
      // Do not stream raw JSON into the Markdown preview pane.
      const result = await generateWithContinuation(
        provider,
        contractPrompt,
        () => {},
        {
          ...config,
          // Keep contract generation lean while still leaving room for reasoning models.
          maxOutputTokens: Math.min(config.maxOutputTokens, 4096),
          maxContinuations: Math.min(config.maxContinuations, 1),
        }
      );

      const parsed = parseArchitectureContract(result.text);
      if (parsed.ok) {
        contract = parsed.contract;
        log.info(
          `[Architecture] Contract ready: ${contract.components.length} components, ${contract.entities.length} entities, ${contract.endpoints.length} endpoints.`
        );
      } else {
        lastContractError = parsed.error;
        log.warn(`[Architecture] Contract attempt ${attempt} invalid: ${parsed.error}`);
      }
    } catch (err) {
      lastContractError = (err as Error)?.message || String(err);
      log.warn(`[Architecture] Contract attempt ${attempt} failed: ${lastContractError}`);
      if (isFatalGenerationError(err)) {
        throw err;
      }
    }
  }

  if (!contract) {
    warnings.push(
      `Could not build a structured Architecture Contract (${lastContractError || "unknown error"}). Fell back to sequential condensed context.`
    );
    log.warn("[Architecture] Proceeding without contract (fallback mode).");
  }

  // Phases 1–8: Generate each section against the canonical contract (or fallback context).
  for (let i = 0; i < total; i++) {
    const spec = ARCHITECTURE_SECTIONS[i];
    const step = i + 1;
    const label = `Architecture ${step}/${total}: ${spec.title}`;
    callbacks.onProgress(`${label}…`, step, total);
    log.info(`[Architecture] Generating section ${step}/${total}: ${spec.title}`);

    let normalized = "";
    let lastError: unknown;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS_PER_SECTION && !normalized; attempt++) {
      try {
        if (attempt > 1) {
          callbacks.onProgress(
            `${label} (retry ${attempt}/${MAX_ATTEMPTS_PER_SECTION})…`,
            step,
            total
          );
        }
        const prompt = buildArchitectureSectionPrompt(
          spec,
          stages,
          contextSections,
          extraInstructions,
          contract
        );
        const result = await generateWithContinuation(
          provider,
          prompt,
          callbacks.onChunk,
          config,
          (msg) => callbacks.onProgress(`${label}: ${msg}`, step, total)
        );

        const candidate = normalizeArchitectureSection(result.text, spec);
        if (isArchitectureSectionEmpty(candidate)) {
          throw new Error("the model returned an empty section");
        }
        normalized = candidate;

        if (result.truncated) {
          warnings.push(
            `Section ${spec.number} (${spec.title}) may be incomplete: the output limit was still reached after ${result.continuations} continuation(s). Consider raising "aidlc.generation.maxOutputTokens".`
          );
        }
      } catch (err) {
        lastError = err;
        log.warn(
          `[Architecture] Section ${step} attempt ${attempt} failed: ${(err as Error).message || err}`
        );
        // Drop any partial text streamed during the failed attempt from the live preview.
        callbacks.onSync(`${assembleArchitectureDocument(documentSections)}\n`);
        if (isFatalGenerationError(err)) {
          throw err;
        }
      }
    }

    if (normalized) {
      contextSections.push(normalized);
    } else {
      firstError ??= lastError;
      const reason = (lastError as Error)?.message || String(lastError);
      warnings.push(`Section ${spec.number} (${spec.title}) could not be generated: ${reason}`);
      normalized = `${architectureSectionHeading(spec)}\n\n> ⚠️ **This section could not be generated** (${reason}). Click **Regenerate** to try again.`;
    }

    documentSections.push(normalized);
    const assembledSoFar = assembleArchitectureDocument(documentSections).trim() + "\n";
    // Trailing newline so the next section's live stream starts on a fresh paragraph.
    callbacks.onSync(`${assembledSoFar}\n`);

    // Incremental save after every section so partial progress is never lost.
    if (callbacks.onCheckpoint) {
      try {
        await callbacks.onCheckpoint(assembledSoFar);
      } catch (err) {
        log.warn(
          `[Architecture] Incremental checkpoint failed after section ${step}: ${(err as Error).message || err}`
        );
      }
    }
  }

  if (contextSections.length === 0 && firstError) {
    throw firstError;
  }

  return {
    content: assembleArchitectureDocument(documentSections).trim() + "\n",
    warnings,
    contract,
  };
}
