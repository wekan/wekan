export function accountUpdateCallback(templateInstance) {
  return error => {
    const usernameMessageElement = templateInstance.$('.username-taken');
    const emailMessageElement = templateInstance.$('.email-taken');
    if (error) {
      const errorElement = error.error;
      if (errorElement === 'username-already-taken') {
        usernameMessageElement.show();
        emailMessageElement.hide();
      } else if (errorElement === 'email-already-taken') {
        usernameMessageElement.hide();
        emailMessageElement.show();
      }
    } else {
      usernameMessageElement.hide();
      emailMessageElement.hide();
      Popup.back();
    }
  };
}

export function toggleBoardChoice(event) {
  let target = $(event.target);
  if (!target.hasClass('js-toggle-board-choose')) {
    target = target.parent();
  }
  const checkboxId = target.attr('id');
  $(`#${checkboxId} .materialCheckBox`).toggleClass('is-checked');
  $(`#${checkboxId}`).toggleClass('is-checked');
}
