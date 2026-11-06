import { useScene } from '@/engine/runtime/SceneProvider';
import type { MagnetView } from '@/engine/magnet/domain';

export const useMagnet = () => useScene().solved as MagnetView | null;
