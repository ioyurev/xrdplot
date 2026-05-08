## Brief overview
This rule documents the specific workflow for testing HighScore Plus Pascal scripts. The user copies script content and tests it directly in the HighScore Plus GUI program rather than running scripts from the command line.

## User interaction workflow
- Scripts are tested by copying the Pascal code content directly into the HighScore Plus script editor
- Testing occurs within the HighScore Plus GUI environment using real XRD data files
- Command-line execution of HighScore scripts is not available in this environment
- Visual verification of script output is performed through the HighScore Plus interface

## Testing approach
- Always provide complete, syntactically correct Pascal script code ready for copy-paste
- Include comprehensive error handling to prevent script crashes in the GUI environment
- Structure output in human-readable formats that can be easily verified in the GUI
- Focus on functionality that can be visually confirmed through file output or GUI interactions

## Development considerations
- Cannot rely on command-line testing or automated script execution
- Must account for GUI-based debugging and error reporting
- Script termination should provide clear user feedback (ShowMessage dialogs)
- File I/O operations should use appropriate GUI dialogs for file selection
- Error messages should be user-friendly and descriptive for GUI display

## Code delivery format
- Provide complete Pascal program code ready for direct use
- Ensure all variable declarations and function definitions are self-contained
- Include proper initialization and cleanup procedures
- Use standard HighScore Plus script conventions and available APIs only
- Structure code with clear section comments for easy navigation

## Verification process
- User tests script by copying content into HighScore Plus script editor
- Script execution and output verification occurs within the GUI
- Results are confirmed through visual inspection of generated files or GUI displays
- Error conditions are reported through ShowMessage or file output mechanisms
