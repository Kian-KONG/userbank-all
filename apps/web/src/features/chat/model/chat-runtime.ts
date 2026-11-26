let activeAbortController: AbortController | null = null;

export function cancelActiveStream(): void {
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }
}

export function beginChatStream(): AbortController {
  cancelActiveStream();
  const ac = new AbortController();
  activeAbortController = ac;
  return ac;
}

export function releaseChatStream(ac: AbortController): void {
  if (activeAbortController === ac) {
    activeAbortController = null;
  }
}
