import type { LicenceId } from '@/types/licence.types';
import { LICENCE_PICTURES } from '@/ui/features/licences/licencePictures';
import { ArtPicture } from '@/ui/primitives';

/** <summary>The picture of what a licence opens. Decorative; the licence's name belongs beside it.</summary> */
export function LicenceArt({ id, className }: { id: LicenceId; className?: string }) {
  return <ArtPicture art={LICENCE_PICTURES[id]} width={66} height={50} className={className} />;
}
