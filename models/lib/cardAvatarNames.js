export function cardAvatarNameField(side) {
  return side === 'minicard' ? 'showMinicardAvatarFullNames' : 'showCardAvatarFullNames';
}

export function showsCardAvatarNames(board, settings, side) {
  const field = cardAvatarNameField(side);
  return (board?.[field] ?? settings?.[field]) === true;
}
