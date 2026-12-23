import { formatValidationErrors } from 'src/engine/core-modules/tool-provider/utils/format-validation-errors.util';
import {
  ViewException,
  ViewExceptionCode,
} from 'src/engine/metadata-modules/view/exceptions/view.exception';
import { WorkspaceMigrationBuilderException } from 'src/engine/workspace-manager/workspace-migration/exceptions/workspace-migration-builder-exception';

// The tool output only carries the error message, so the code goes into it
export const toCodedViewError = (error: unknown): unknown => {
  if (error instanceof ViewException) {
    return new ViewException(`${error.code}: ${error.message}`, error.code);
  }

  if (error instanceof WorkspaceMigrationBuilderException) {
    const codes = Object.values(
      error.failedWorkspaceMigrationBuildResult.report,
    )
      .flat()
      .flatMap(({ errors }) => errors.map(({ code }) => code));

    return new ViewException(
      `${[...new Set(codes)].join(', ')}: ${formatValidationErrors(error)}`,
      ViewExceptionCode.INVALID_VIEW_DATA,
    );
  }

  return error;
};
