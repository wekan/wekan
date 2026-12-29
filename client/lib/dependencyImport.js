export function readDependencyFile(event, tpl) {
  const file = event.currentTarget.files && event.currentTarget.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => tpl.fileText.set(e.target.result || '');
  reader.readAsText(file);
}
