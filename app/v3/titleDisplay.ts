// Keep the original 024 database categories for compatibility with existing installs.
const collectionGroups = new Set(['ロボット別','レアリティ別','カラバリ','カラーバリエーション','ロボット×レア']);

export function titleGroup(category?:string) {
  return category && collectionGroups.has(category) ? 'ガチャ' : category ?? '通常';
}

export function titleCondition(hint:string) {
  return hint.replace('の色違い（基本色を除く）','のカラーバリエーション（基本色を除く）');
}
