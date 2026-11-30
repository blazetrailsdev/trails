export type Only<M, K extends keyof M> = { [P in K]: M[P] };
