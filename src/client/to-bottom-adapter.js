export const TO_BOTTOM_ATTRIBUTE = 'data-prts-to-bottom'

export const toBottomMarker = {
  attribute: TO_BOTTOM_ATTRIBUTE,
  classify: button => [...button.classList].some(token => token.endsWith('_toBottom')) ? '' : null,
}
