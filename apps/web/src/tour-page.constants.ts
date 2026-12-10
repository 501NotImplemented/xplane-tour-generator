/** Numbers of the open tour's pages. */
import { CommonKey } from '@xtour/core';
import { EditPart } from './tour-page';

/** How long after the last key the details are saved. */
export const AutosaveDelayMs = 800;

export const EditPartLabels: Readonly<Record<EditPart, CommonKey>> = {
  [EditPart.route]: CommonKey.toursEditRoute,
  [EditPart.rules]: CommonKey.toursEditRules,
  [EditPart.look]: CommonKey.toursEditLook,
  [EditPart.publish]: CommonKey.toursEditPublish,
};
