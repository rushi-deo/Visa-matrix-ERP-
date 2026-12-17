import logger from "./logger.js";

export const createRollbackTransaction = () => {
  const rollbackSteps = [];

  const addRollback = (label, handler) => {
    rollbackSteps.unshift({ label, handler });
  };

  const rollback = async (cause) => {
    const failures = [];
    for (const step of rollbackSteps) {
      try {
        await step.handler();
      } catch (error) {
        failures.push({
          step: step.label,
          message: error instanceof Error ? error.message : String(error),
        });
        logger.error("Rollback step failed", {
          step: step.label,
          cause: cause?.message || null,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    return failures;
  };

  return {
    addRollback,
    rollback,
  };
};
