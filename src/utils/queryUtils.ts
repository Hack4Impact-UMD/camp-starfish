import { QueriesOptions, QueriesResults, UseQueryOptions, UseQueryResult } from "@tanstack/react-query"

/* When an object returned from queriesOptions is passed into a suspense query, there will be a TypeScript error as the types for this includes
   fields that are only applicable on normal queries. However, as long as none of those unallowed fields are used, that error can be ignored. The
   disallowed fields are documented here: https://tanstack.com/query/latest/docs/framework/react/reference/functions/useSuspenseQuery */
export function queriesOptions<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  T extends Array<UseQueryOptions<any, any, any, any>>,
  TCombinedResult = QueriesResults<T>,
>(options: {
  queries: readonly [...QueriesOptions<T>]
  combine?: (result: QueriesResults<T>) => TCombinedResult
  subscribed?: boolean
}) {
  return options
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ResultsData<TResults extends readonly UseQueryResult<any, any>[]> = {
  [K in keyof TResults]: Exclude<TResults[K]["data"], undefined>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type CombinedQueries<TResults extends readonly UseQueryResult<any, any>[], TCombinedData = ResultsData<TResults>> = {
  data: TCombinedData | undefined;
  errors: Error[];
  isError: boolean;
  isPending: boolean;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function pickData<TResults extends readonly UseQueryResult<any, any>[]>(results: TResults): ResultsData<TResults> {
  return results.map(result => result.data) as ResultsData<TResults>;
}

export function combineQueries<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const TResults extends readonly UseQueryResult<any, any>[],
  TCombinedData = ResultsData<TResults>,
>(
  results: TResults,
  combineData?: (data: ResultsData<TResults>) => TCombinedData,
): CombinedQueries<TResults, TCombinedData> {
  const data = pickData(results);
  return {
    data: data.some(d => d === undefined) ? undefined : combineData ? combineData(data) : data as TCombinedData,
    errors: results.filter(result => result.isError).map(result => result.error),
    isError: results.some(result => result.isError),
    isPending: results.some(result => result.isPending)
  }
}