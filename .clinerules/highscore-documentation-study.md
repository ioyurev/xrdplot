## Brief overview
When developing scripts for HighScore Plus, it's essential to study the official documentation contained in the XHP folder's HTML files. This local documentation provides the most accurate and complete information about object properties, method signatures, and correct API usage patterns.

## Documentation study requirements
- Always examine the XHP folder's HTML documentation before attempting to access object properties
- Study the type definitions in XHP/10_script_typedefinitions.htm to understand object structures
- Review specific object documentation (e.g., XHP/10_script_tcell.htm, XHP/10_script_tphase.htm) for correct property names and access patterns
- Pay attention to return types and whether properties return objects that require additional access (e.g., .Value property for TRefinableValue)

## Common pitfalls to avoid
- Don't assume property names follow standard naming conventions - they may be capitalized differently than expected
- Don't access object properties directly without checking documentation - many return wrapper objects requiring additional property access
- Don't ignore return types in documentation - TRefinableValue requires .Value access, TExtendedValue requires .Value access

## Best practices for property access
- Always verify the correct capitalization of property names in the documentation
- Check if properties return wrapper objects that require additional property access (e.g., .Value for TRefinableValue)
- Use proper exception handling when accessing properties that may not be available
- Test scripts with sample data to verify correct property access before deployment

## Example documentation files to study
- XHP/10_script_tcell.htm - For cell parameter access (shows A, B, C, Alpha, Beta, Gamma properties return TRefinableValue)
- XHP/10_script_trefinablevalue.htm - For understanding .Value property access
- XHP/10_script_tphase.htm - For phase object properties
- XHP/10_script_typedefinitions.htm - For type definitions like TExtendedValue structure

## Implementation approach
When implementing property access:
1. First, consult the relevant object's HTML documentation file
2. Verify the exact property name capitalization
3. Check the return type of the property
4. If the property returns a wrapper object (TRefinableValue, TExtendedValue), access the appropriate sub-property (.Value)
5. Implement proper exception handling around property access
6. Test with actual HighScore Plus data to verify correct behavior
