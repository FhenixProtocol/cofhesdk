import type { CofheClient } from '@cofhe/sdk';
import { useCofheContext } from '../providers';
import type { CofheConfigWithReact } from '@/config';

export type UseCofheClientReturnType = CofheClient<CofheConfigWithReact>;

export const useCofheClient = (): UseCofheClientReturnType => {
  return useCofheContext().client;
};
