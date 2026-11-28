-- Fill in the table of contents of the final report and export it as PDF,
-- using Microsoft Word for Mac. Run from the repository folder after
-- docs/build_final_report.py:
--     osascript docs/tools/update_report_in_word.applescript
-- Word must not be showing a dialog; if a run hangs, look for a hidden Word
-- dialog and answer it, or quit Word and run again.

on run
	set here to do shell script "pwd"
	set docPath to here & "/output/docx/CSC430_Fat_Rat_Final_Report.docx"
	set pdfPath to here & "/output/pdf/CSC430_Fat_Rat_Final_Report.pdf"
	do shell script "mkdir -p " & quoted form of (here & "/output/pdf")
	tell application "Microsoft Word"
		open (POSIX file docPath)
		repeat 40 times -- opening is not instant
			if (count of documents) > 0 then exit repeat
			delay 0.5
		end repeat
		set theDoc to active document
		update (table of contents 1 of theDoc)
		save theDoc
		save as theDoc file name pdfPath file format format PDF
		close theDoc saving no
	end tell
	return "updated the table of contents and saved " & pdfPath
end run
