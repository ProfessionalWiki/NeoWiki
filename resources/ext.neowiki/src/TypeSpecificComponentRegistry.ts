import type { Component } from 'vue';
import type { Icon } from '@wikimedia/codex-icons';
import type { PropertyTypeRegistration } from '@/domain/PropertyTypeRegistration';

export interface TypeSpecificEditors {
	valueEditor: Component;
	attributesEditor: Component;
	displayAttributesEditor?: Component;
}

/**
 * A type registered without editors gets them through registerEditors, as NeoWiki's own types do once the editors'
 * code has loaded.
 */
export interface TypeSpecificStuff extends Partial<TypeSpecificEditors> {
	valueDisplayComponent: Component;
	valueText?: PropertyTypeRegistration[ 'valueText' ];
	label: string;
	icon: Icon;
}

export class TypeSpecificComponentRegistry {

	private typeMap: Map<string, TypeSpecificStuff> = new Map();

	private unregisteredTypeFallback: TypeSpecificStuff | undefined;

	public registerType(
		propertyType: string,
		stuff: TypeSpecificStuff,
	): void {
		this.typeMap.set( propertyType, stuff );
	}

	/**
	 * A type registered with editors of its own keeps them, such as an extension's registered under the name of one
	 * of NeoWiki's own types.
	 */
	public registerEditors( propertyType: string, editors: TypeSpecificEditors ): void {
		const stuff = this.typeMap.get( propertyType );

		if ( stuff !== undefined && stuff.valueEditor === undefined ) {
			this.typeMap.set( propertyType, { ...stuff, ...editors } );
		}
	}

	/**
	 * Components used to render a property type that is not registered (e.g. owned
	 * by a disabled or failed extension). When set, the per-type getters degrade to
	 * these instead of throwing, so a single unregistered type does not take down the
	 * whole view. The fallback is never offered as a selectable type.
	 */
	public setUnregisteredTypeFallback( stuff: TypeSpecificStuff ): void {
		this.unregisteredTypeFallback = stuff;
	}

	/**
	 * Returns a Component following ValueDisplayContract.vue.
	 * The builder of the Component is responsible for providing a PropertyDefinition of the correct type.
	 */
	public getValueDisplayComponent( propertyType: string ): Component {
		return this.resolveType( propertyType ).valueDisplayComponent;
	}

	private resolveType( propertyType: string ): TypeSpecificStuff {
		const stuff = this.typeMap.get( propertyType );
		if ( stuff !== undefined ) {
			return stuff;
		}

		if ( this.unregisteredTypeFallback !== undefined ) {
			return this.unregisteredTypeFallback;
		}

		throw new Error( `Unknown property type: ${ propertyType }` );
	}

	/**
	 * Returns a Component following ValueInputContract.vue.
	 * The builder of the Component is responsible for providing a PropertyDefinition of the correct type.
	 */
	public getValueEditingComponent( propertyType: string ): Component {
		return this.resolveEditors( propertyType ).valueEditor;
	}

	private resolveEditors( propertyType: string ): TypeSpecificEditors {
		const { valueEditor, attributesEditor, displayAttributesEditor } = this.resolveType( propertyType );

		if ( valueEditor === undefined || attributesEditor === undefined ) {
			throw new Error( `The editors of property type ${ propertyType } are not registered` );
		}

		return { valueEditor, attributesEditor, displayAttributesEditor };
	}

	/**
	 * Returns a Component following AttributesEditorContract.vue.
	 * The builder of the Component is responsible for providing a PropertyDefinition of the correct type.
	 */
	public getAttributesEditor( propertyType: string ): Component {
		return this.resolveEditors( propertyType ).attributesEditor;
	}

	/**
	 * Returns a Component following DisplayAttributesEditorContract.ts.
	 * The builder of the Component is responsible for providing a PropertyDefinition of the correct type.
	 */
	public getDisplayAttributesEditor( propertyType: string ): Component | undefined {
		return this.resolveEditors( propertyType ).displayAttributesEditor;
	}

	public getValueText( propertyType: string ): PropertyTypeRegistration[ 'valueText' ] {
		return this.typeMap.get( propertyType )?.valueText;
	}

	public getPropertyTypes(): string[] {
		return Array.from( this.typeMap.keys() );
	}

	public getLabelsAndIcons(): { value: string; label: string; icon: Icon }[] {
		return Array.from( this.typeMap.entries() )
			.map( ( [ value, { label, icon } ] ) => ( {
				value: value, // TODO: rename to name or formatName
				label: label,
				icon: icon,
			} ) );
	}

	public getIcon( propertyType: string ): Icon {
		return this.resolveType( propertyType ).icon;
	}

	public getLabel( propertyType: string ): string {
		return this.resolveType( propertyType ).label;
	}

}
