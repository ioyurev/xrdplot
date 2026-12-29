import { UiLocale } from './models';

function technicalDetail(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

export function describeLoadFailure(
  fileName: string,
  error: unknown,
  locale: UiLocale,
): string {
  const isRu = locale === 'ru';
  const detail = technicalDetail(error);
  const lower = detail.toLowerCase();
  if (fileName.toLowerCase().endsWith('.json')) {
    return isRu
      ? `Файл «${fileName}» не похож на сохранённый проект xrdplot: JSON повреждён или создан другой версией. Подробности — в журнале загрузки.`
      : `“${fileName}” is not a valid xrdplot project snapshot: the JSON is corrupted or from another version. See the loading log for details.`;
  }
  if (lower.includes('version')) {
    return isRu
      ? `Файл «${fileName}» не удалось разобрать: версия формата HPF не поддерживается. Сохраните файл в HighScore Plus и повторите загрузку; подробности — в журнале.`
      : `Could not parse “${fileName}”: this HPF format version is not supported. Re-save it in HighScore Plus and try again; see the loading log for details.`;
  }
  if (fileName.toLowerCase().endsWith('.hpf') || fileName.toLowerCase().endsWith('.bak')) {
    return isRu
      ? `Файл «${fileName}» не удалось разобрать: заголовок или структура HPF повреждены либо файл сохранён другой программой. Откройте его в HighScore Plus и сохраните заново; подробности — в журнале.`
      : `Could not parse “${fileName}”: the HPF header or structure is damaged or written by another tool. Re-save the file in HighScore Plus; see the loading log for details.`;
  }
  return isRu
    ? `Файл «${fileName}» не удалось разобрать: это не экспорт HighScore Plus (*_XRD_Export.txt) и не проект .json. Подробности — в журнале загрузки.`
    : `Could not parse “${fileName}”: expected a HighScore Plus export (*_XRD_Export.txt) or project .json. See the loading log for details.`;
}
