# HighScore Plus XRD Data Export Script

A comprehensive Pascal script for exporting structured X-ray diffraction (XRD) data from PANalytical HighScore Plus software in tab-separated format.

## Overview

This project provides a complete solution for exporting detailed XRD data from HighScore Plus documents. The main script (`export_data.pas`) extracts comprehensive information including document metadata, scan parameters, phase information, peak data, refinement parameters, and raw scan points with both observed and calculated intensities.

## Features

- **Structured Data Export**: Outputs data in organized sections with clear headers
- **Comprehensive Coverage**: Includes all major XRD data types:
  - Document metadata and file information
  - Scan parameters and radiation properties
  - Phase information with cell parameters
  - Peak data with assignments
  - Refinement statistics and parameters
  - Raw scan points (observed and calculated intensities)
- **Error Handling**: Robust error protection with safe data access functions
- **Memory Efficient**: Streaming output for large datasets
- **High Compatibility**: Tested with HighScore Plus version 3.0.5.15611

## File Structure

- `export_data.pas` - Main export script with comprehensive data extraction
- `format_html.py` - Python utility for formatting HTML documentation
- `XHP/` - HighScore Plus documentation files (not included in this repo, copy and extract from your distribution)
- `check_methods.pas` - Additional Pascal utilities
- `ScriptinginHighScorePlus_Rev52.pdf` - HighScore Plus scripting documentation

## Usage

1. Open an XRD document in HighScore Plus
2. Copy the Pascal code from `export_data.pas` into the HighScore Plus script editor
3. Run the script
4. Select output file location when prompted
5. Review the exported structured data in the generated text file

The exported file will contain multiple sections:
- `[GENERAL]` - Export metadata
- `[DOCUMENT]` - Document information
- `[FILE_INFORMATION]` - File properties
- `[DATASET]` - Dataset parameters
- `[RADIATION]` - Radiation properties
- `[SCAN_PROPERTIES]` - Scan settings
- `[STATISTICS]` - Data statistics
- `[GLOBAL_PARAMETERS]` - Refinement parameters
- `[PHASES]` - Phase information with cell parameters
- `[REFINEMENT_SUMMARY]` - Refinement summary
- `[PEAKS]` - Peak data with assignments
- `[DATA_POINTS]` - Raw scan data

## Export Format

The data is exported in tab-separated values (TSV) format with structured sections:
- Headers clearly define each data section
- Tab-separated values for easy import into spreadsheet applications
- Multiple data types organized in logical sections
- Peak assignments to phases where available

## Python Utilities

The `format_html.py` script provides HTML formatting capabilities for the documentation files in the XHP directory, ensuring proper formatting of the HighScore Plus documentation for easy AI assistance. The script automatically processes all HTML files in the `XHP/` directory relative to the script's location.

## Requirements

- HighScore Plus (tested with version 3.0.5.15611)
- For HTML docs formatting: Python with BeautifulSoup4 library

## Error Handling

The script includes comprehensive error handling:
- Safe property access with fallback to 'N/A' for inaccessible properties
- Document structure validation before processing
- Memory-efficient streaming output
- Graceful handling of missing data

## Version History

- **Version 1.0**: Initial release with comprehensive XRD data export
- **Last Modified**: September 28, 2025
- **Author**: Ilya Yurev with Cline AI Assistant

## Contributing

This project is designed for the PANalytical HighScore Plus community. Contributions for additional data export features or improvements are welcome.

## License

This project is available as-is for research and academic use.
