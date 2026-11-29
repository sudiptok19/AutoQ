/* The dispatch route: the redesigned page by default, the classic one with ?ui=classic until sign-off. */
import { useUiMode } from '../lib/uiMode'
import Dispatch from './Dispatch'
import DispatchV2 from './DispatchV2'

export default function DispatchPage() {
  return useUiMode() === 'classic' ? <Dispatch /> : <DispatchV2 />
}
