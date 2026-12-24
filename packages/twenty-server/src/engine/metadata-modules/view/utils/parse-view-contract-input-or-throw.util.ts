import { type z } from 'zod';

import {
  ViewException,
  ViewExceptionCode,
} from 'src/engine/metadata-modules/view/exceptions/view.exception';

export const parseViewContractInputOrThrow = <TSchema extends z.ZodType>(
  schema: TSchema,
  input: unknown,
): z.infer<TSchema> => {
  const result = schema.safeParse(input);

  if (!result.success) {
    throw new ViewException(
      `The view contract is not valid: ${result.error.issues
        .map(({ path, message }) => `${path.join('.')}: ${message}`)
        .join('; ')}`,
      ViewExceptionCode.INVALID_VIEW_DATA,
    );
  }

  return result.data;
};
