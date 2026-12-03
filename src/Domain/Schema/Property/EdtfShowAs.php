<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Domain\Schema\Property;

enum EdtfShowAs: string {

	case Words = 'words';
	case Edtf = 'edtf';
	case EdtfAndWords = 'edtfAndWords';

}
