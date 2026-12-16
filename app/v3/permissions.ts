// The database authorizes each RPC. Keep user-facing permission errors consistent.
export const accessErrors={
  admin_only:'管理者権限が必要です。',
  suspended:'このアカウントは利用停止中です。',
  not_member:'研究室への参加登録が必要です。',
  unverified_email:'メール認証を完了してから再度お試しください。'
};
export function accessError(message:string){
  return Object.hasOwn(accessErrors,message)?accessErrors[message as keyof typeof accessErrors]:undefined;
}
