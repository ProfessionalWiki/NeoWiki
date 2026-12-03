<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\EntryPoints\REST;

use MediaWiki\Rest\HttpException;
use MediaWiki\Rest\RequestData;
use MediaWiki\Tests\Rest\Handler\HandlerTestTrait;
use ProfessionalWiki\NeoWiki\EntryPoints\REST\HumanizeEdtfApi;
use ProfessionalWiki\NeoWiki\Tests\NeoWikiIntegrationTestCase;

/**
 * @covers \ProfessionalWiki\NeoWiki\EntryPoints\REST\HumanizeEdtfApi
 * @group Database
 */
class HumanizeEdtfApiTest extends NeoWikiIntegrationTestCase {
	use HandlerTestTrait;

	public function testRejectsRequestWithoutValueParam(): void {
		$this->expectException( HttpException::class );
		$this->expectExceptionCode( 400 );

		$this->executeHandler(
			new HumanizeEdtfApi(),
			new RequestData( [ 'method' => 'GET' ] )
		);
	}

	public function testReturnsTheReadingOfEachValueInOrder(): void {
		$values = $this->humanizedValues( 'not-a-date|1985?' );

		$this->assertSame( [ 'not-a-date', '1985?' ], array_column( $values, 'value' ) );
		$this->assertNull( $values[0]['humanized'] );
		$this->assertNotNull( $values[1]['humanized'] );
		$this->assertNotSame( '1985?', $values[1]['humanized'] );
	}

	public function testReadsTheOtherValuesWhenTheLibraryFailsOnOne(): void {
		$values = $this->humanizedValues( '9223372036854775807-24|1985?' );

		$this->assertNull( $values[0]['humanized'] );
		$this->assertNotNull( $values[1]['humanized'] );
	}

	/**
	 * @return array<int, array{value: string, humanized: ?string}>
	 */
	private function humanizedValues( string $value ): array {
		$response = $this->executeHandler(
			new HumanizeEdtfApi(),
			new RequestData( [
				'method' => 'GET',
				'queryParams' => [ 'value' => $value, 'language' => 'en' ],
			] )
		);

		$this->assertSame( 200, $response->getStatusCode() );

		return json_decode( $response->getBody()->getContents(), true )['values'];
	}

}
