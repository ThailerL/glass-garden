import { createContext } from '../context';

// One watch covers the whole node, so a bump makes every listing on screen re-read itself
export class FileRefresh {
	revision = $state(0);

	bump() {
		this.revision++;
	}
}

const fileRefreshContext = createContext<FileRefresh>('FILE_REFRESH');

export function setFileRefresh() {
	return fileRefreshContext.set(new FileRefresh());
}

export const getFileRefresh = fileRefreshContext.get;
