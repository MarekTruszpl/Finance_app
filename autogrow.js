// autogrow.js — поле комментария, которое растёт вместе с текстом, и счётчик знаков.
// Высоту задаёт CSS (.grow): скрытая копия текста растягивает поле, поэтому работает и на скрытой вкладке.

// Вызывать после каждого изменения значения, в том числе из кода
export function syncComment(id) {
  const field = document.getElementById(id);
  if (!field) return;
  if (field.parentElement?.dataset) field.parentElement.dataset.value = field.value;
  const count = document.getElementById(`${id}-count`);
  if (count) count.textContent = `${field.value.length}/200`;
}

export function initComment(id) {
  const field = document.getElementById(id);
  if (!field) return;
  field.addEventListener('input', () => {
    // Комментарий — один абзац: вставленные переносы строк заменяем пробелом
    if (/[\r\n]/.test(field.value)) field.value = field.value.replace(/[\r\n]+/g, ' ');
    syncComment(id);
  });
  field.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') { event.preventDefault(); field.blur(); } // «Ввод» убирает клавиатуру
  });
  syncComment(id);
}
