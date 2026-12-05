import type { Account, Card } from '../domain/models';
import { metadata } from './seed';

/** New metadata only: never rewrite the legacy account, journals or postings. */
export function legacyCardMetadata(account: Account): Card {
  return {
    ...metadata(account.profileId),
    accountId: account.id,
    color: '#075e4a',
    aliases: [],
    status: account.archived ? 'archived' : 'active',
  };
}
