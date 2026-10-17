# HighScore Plus export script

`export_data.pas` is a user script for HighScore Plus 3.0.5. It writes the structural data of an
open diffraction document into a text file: general parameters, document parameters, statistics,
phases with their cells, peaks and data points.

## Installation

The installation is the one described by the HighScore Plus help (Chapter 10, *User scripts*, and
the worked example in Chapter 3, *AddCoDispersionData.pas*):

1. Open **Customize → Parameter Sets → User Scripts** and load the script file `export_data.pas`.
2. Click the compile button and wait some seconds to compile the script and test it. If the
   compiler detects an error, it shows the position of the error in an additional window when you
   click the OK button.
3. Confirm with **OK** twice, then save the compiled script as a parameter set under a name
   (for example `Export all`).
4. Make the script part of a **user batch program** — existing scripts are made part of a user
   batch program while you save it — or run it directly from the **Tools** menu for testing.

A single script is first compiled and then stored as a **user script function** parameter set; the
batch calls it by that name.

## After upgrading HighScore Plus

Scripts must be recompiled: the help states that existing scripts from a previous version must be
recompiled in order to run them in the latest version 3.0. Saving the parameter set alone does not
rebuild the compiled script.
