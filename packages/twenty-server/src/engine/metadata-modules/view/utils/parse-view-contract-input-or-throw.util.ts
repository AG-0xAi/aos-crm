import { type MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { type z } from 'zod';

import {
  ViewException,
  ViewExceptionCode,
} from 'src/engine/metadata-modules/view/exceptions/view.exception';

const getUserFriendlyMessage = (item?: PropertyKey): MessageDescriptor => {
  switch (item) {
    case 'universe':
      return msg`Say which records the view shows.`;
    case 'fieldSources':
      return msg`The source of one of the fields is not valid.`;
    case 'events':
      return msg`One of the events is not valid. Check its name, its fields and who reacts to it.`;
    case 'responsible':
      return msg`Choose who keeps the view up to date.`;
    case 'ownerWorkspaceMemberId':
      return msg`Choose who answers for the view.`;
    case 'expectedFreshnessDays':
      return msg`The days without changes must be a whole number between 1 and 3650.`;
    case 'expiresOn':
      return msg`The expiry date is not valid.`;
    default:
      return msg`The view contract is not valid.`;
  }
};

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
      {
        userFriendlyMessage: getUserFriendlyMessage(
          result.error.issues[0].path[0],
        ),
      },
    );
  }

  return result.data;
};
