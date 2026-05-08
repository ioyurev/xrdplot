
## Brief overview
This rule documents the important distinction between API properties documented in HighScore Plus help files and those that are actually accessible at runtime. Some properties appear in documentation but throw "Property not found" errors when accessed in scripts, requiring careful validation of API availability.

## Documented but inaccessible properties
- AsReceivedWeightPercentage - Property "AsReceivedWeightPercentage" not found at runtime
- ReCalculatedWeightPercentage - Property "ReCalculatedWeightPercentage" not found at runtime
- TRefinableValue.LastShift - Last shift properties not accessible in some contexts
- TScan.ScanProperties - ScanProperties object not accessible at runtime (contains SampleName, SampleID, SamplePreparedBy, DiffractometerType, TubeCurrent, TubeVoltage, Temperature, Humidity, StartTimeStamp, ScanMode, ScanTime, etc.)
- (Update this list as more inaccessible properties are discovered)

## Validation approach
- Always test API property access in HighScore Plus GUI environment, not just rely on documentation
- Use try-catch blocks around property access to handle inaccessible properties gracefully
- When "Property not found" errors occur, remove the property from both header definitions and data export
- Verify that header columns match exactly what is being exported in data rows

## Error handling strategy
- Implement comprehensive error handling for property access operations
- Provide fallback values (like 'N/A') when properties are not accessible
- Log specific property names that fail to load for future reference in this rule

## Continuous improvement
- Update this rule file whenever new inaccessible API properties are discovered during script development
- Maintain a running list of known problematic properties to avoid repeated errors
- Cross-reference findings with actual script testing results rather than documentation alone
