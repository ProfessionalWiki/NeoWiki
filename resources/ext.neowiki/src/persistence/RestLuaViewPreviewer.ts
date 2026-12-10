import type { LuaViewPreviewer, RenderedLuaView } from '@/application/LuaViewPreviewer.ts';
import type { Layout } from '@/domain/Layout.ts';
import type { SubjectId } from '@/domain/SubjectId.ts';
import type { HttpClient } from '@/infrastructure/HttpClient/HttpClient.ts';
import { LayoutSerializer } from '@/persistence/LayoutSerializer.ts';

export class RestLuaViewPreviewer implements LuaViewPreviewer {

	public constructor(
		private readonly mediaWikiRestApiUrl: string,
		private readonly httpClient: HttpClient,
	) {
	}

	public async preview( layout: Layout, subjectId: SubjectId ): Promise<RenderedLuaView> {
		const response = await this.httpClient.post(
			`${ this.mediaWikiRestApiUrl }/neowiki/v0/layout/${ encodeURIComponent( layout.getName() ) }/preview`,
			{
				subjectId: subjectId.text,
				layout: JSON.parse( new LayoutSerializer().serializeLayout( layout ) ),
			},
		);

		if ( !response.ok ) {
			throw new Error( 'Error rendering the preview of a Lua View' );
		}

		return await response.json() as RenderedLuaView;
	}

}
