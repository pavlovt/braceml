// Stands in for 'vscode-languageclient/node', which needs 'vscode': it keeps the options of each client.
export const TransportKind = { ipc: 1 };
export const clients: LanguageClient[] = [];

export class LanguageClient {
  constructor(
    readonly id: string,
    readonly name: string,
    readonly server: unknown,
    readonly options: { documentSelector: { scheme: string; language: string }[] },
  ) {
    clients.push(this);
  }

  start(): Promise<void> {
    return Promise.resolve();
  }

  stop(): Promise<void> {
    return Promise.resolve();
  }
}
