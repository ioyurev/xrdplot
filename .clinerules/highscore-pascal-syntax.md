## Brief overview
This rule documents the specific Pascal syntax limitations and requirements in HighScore Plus scripting environment. These rules should be followed when developing Pascal scripts for HighScore Plus to avoid compilation errors and ensure compatibility, particularly focusing on common errors like "Error: 'do' expected, but ':' found".

## Error identification and diagnosis
- When encountering syntax errors, first identify the exact line number and error message from the compiler
- Pay special attention to lines containing exception handlers, loops, and conditional statements as these are common sources of syntax errors
- Use line counting tools or editors to locate the specific line mentioned in the error message
- Look for missing "do" keywords in for/while/if statements and missing semicolons or incorrect syntax in exception handling

## Unsupported Pascal features
- Do not use advanced enum syntax with value assignments (e.g., `TEnum = (value1 = 0, value2 = 1)`)
- Avoid "with" statements for object property access
- Do not use `OleVariant` or `Variant` types - use specific types like `Double`, `Integer`, `string`
- Avoid `VarIsNull` and `VarIsEmpty` functions - use try-catch instead
- Do not use exception variable declarations like `on E: Exception do` - use simple `except` blocks

## Exception handling best practices
- Avoid using "on E: Exception do" syntax in HighScore Plus Pascal scripts as it may not be fully supported by the compiler
- Use simple "try...except...end" blocks instead of complex exception type declarations
- When exception handling is needed, use basic except blocks without specific exception variable declarations
- Ensure all try blocks have matching except/end blocks and all begin statements have matching end statements
- Avoid complex exception handling with multiple catch blocks
- Use basic error handling with generic except statements
- Always wrap potentially failing property access in try-catch blocks

## Syntax verification workflow
- Before finalizing Pascal scripts, review all loop constructs to ensure proper "do" keyword usage
- Check that all nested blocks have proper begin/end pairing
- Verify that exception handlers follow the simple try/except pattern compatible with HighScore Plus
- Test compilation frequently during development to catch syntax errors early

## Debugging approach
- When syntax errors occur, examine the line referenced in the error message and the surrounding context
- Look for mismatched syntax patterns like missing "do" keywords after for/while/if statements
- Check for proper nesting of begin/end blocks and try/except constructs
- Remove complex Pascal features that may not be supported by the HighScore Plus scripting engine

## Type declarations and usage
- Use basic Pascal types (`Integer`, `Double`, `Boolean`, `string`) instead of complex variants
- When accessing TRefinableValue objects, access the `.Value` property directly
- Use simple case statements with integer values rather than typed enums
- Avoid complex type definitions not supported by HighScore Plus Pascal compiler

## Function and procedure syntax
- Use simple parameter types (avoid complex variants)
- Keep function signatures straightforward and compatible with basic Pascal types
- Use `const` parameters when appropriate for performance
- Avoid nested procedures and functions if possible

## Best practices for HighScore Plus Pascal
- Test syntax compatibility frequently during development
- Refer to HighScore Plus documentation for supported language features
- Keep code modular but avoid advanced Pascal features
- Use consistent error handling patterns throughout the script
- Validate object assignments before property access
