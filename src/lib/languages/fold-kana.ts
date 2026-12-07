export function foldKana(text: string): string {
  return text.normalize('NFKC').replace(/[ァ-ヶ]/g, (kana) =>
    String.fromCharCode(kana.charCodeAt(0) - 0x60),
  );
}
