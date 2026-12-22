import type { HouseChatLinkInfo } from '../api/types.ts';

export function houseChatNote(state: { on: boolean; failed: boolean; chatLink?: HouseChatLinkInfo | null }): string {
  if (state.failed) return "That didn't save. Try again.";
  if (!state.on) return 'Off. Nothing is posted.';
  if (!state.chatLink) return 'On. Posting starts once your house chat is linked. Never proof photos.';
  const ch = state.chatLink.channel === 'telegram' ? 'Telegram' : 'WhatsApp';
  return `On. Posting rota, turns and results to your linked ${ch}${state.chatLink.isTestChat ? ' test' : ''} chat. Never proof photos.`;
}
