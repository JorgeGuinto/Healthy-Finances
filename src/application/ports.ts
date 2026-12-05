import type { State } from '../domain/models';

/** Adapter must serialize writes and commit every table or none, including callback errors. */
export interface UnitOfWork {
  read(): Promise<State>;
  run<T>(work: (state: State) => T): Promise<T>;
  replace(state: State): Promise<void>;
}
