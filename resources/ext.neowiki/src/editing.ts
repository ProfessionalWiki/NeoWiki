// The build's entry for ext.neowiki.editing, which offers no API of its own. It runs before any editor renders.
import { NeoWikiExtension } from '@/NeoWikiExtension.ts';
import { registerBuiltInEditors } from '@/presentation/builtInEditors.ts';

registerBuiltInEditors( NeoWikiExtension.getInstance().getTypeSpecificComponentRegistry() );
