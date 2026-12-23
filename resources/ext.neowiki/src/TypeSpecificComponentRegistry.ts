import type { Component } from 'vue';
import type { Icon } from '@wikimedia/codex-icons';
import type { PropertyTypeRegistration } from '@/domain/PropertyTypeRegistration';

export interface TypeSpecificEditingComponents {
	inputComponent?: Component;
	attributesEditor?: Component;
	displayAttributesEditor?: Component;
}

export interface TypeSpecificStuff extends TypeSpecificEditingComponents {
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
	 * Only a type still lacking an input or attributes editor gets them here, so a type registered with editing
	 * components of its own keeps those, such as an extension's registered under the name of one of NeoWiki's own types.
	 */
	public registerEditingComponents( propertyType: string, components: TypeSpecificEditingComponents ): void {
		const stuff = this.typeMap.get( propertyType );

		if ( stuff !== undefined && ( stuff.inputComponent === undefined || stuff.attributesEditor === undefined ) ) {
			this.typeMap.set( propertyType, { ...stuff, ...components } );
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
	public getInputComponent( propertyType: string ): Component {
		return this.registeredEditingComponent( propertyType, this.resolveType( propertyType ).inputComponent );
	}

	private registeredEditingComponent( propertyType: string, component: Component | undefined ): Component {
		if ( component === undefined ) {
			throw new Error( `The editing components of property type ${ propertyType } are not registered` );
		}

		return component;
	}

	/**
	 * Returns a Component following AttributesEditorContract.vue.
	 * The builder of the Component is responsible for providing a PropertyDefinition of the correct type.
	 */
	public getAttributesEditor( propertyType: string ): Component {
		return this.registeredEditingComponent( propertyType, this.resolveType( propertyType ).attributesEditor );
	}

	/**
	 * Returns a Component following DisplayAttributesEditorContract.ts.
	 * The builder of the Component is responsible for providing a PropertyDefinition of the correct type.
	 */
	public getDisplayAttributesEditor( propertyType: string ): Component | undefined {
		return this.resolveType( propertyType ).displayAttributesEditor;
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
