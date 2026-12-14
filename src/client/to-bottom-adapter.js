import { createButtonMarkers } from './button-markers.js'

export const TO_BOTTOM_ATTRIBUTE = 'data-prts-to-bottom'

export function createToBottomAdapter({ document, window, root }) {
  return createButtonMarkers({
    document, window, root,
    attribute: TO_BOTTOM_ATTRIBUTE,
    attributeFilter: ['class'],
    classify: button => [...button.classList].some(token => token.endsWith('_toBottom')) ? '' : null,
  })
}
