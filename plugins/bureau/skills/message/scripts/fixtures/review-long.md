The import dedupe half works for the single-file case, with one thing to fix before merge. :+1:

With the flag on, each sheet keeps its own row keys, and merge is still the sheet-scoped one from DATA-212. A duplicate row counts against the full set of keys across the file's open sheets, so 3 duplicates still stop the import across sheets. With the flag off, or if the flag service fails (the default is false), behaviour is the same as today.

To fix before merge, upload and merge read the flag with different context:
• Upload uses the uploader's workspace (currentUser). Merge (`mergeImportRows`) uses the row's workspaceId, which comes from the file lookup and can be another workspace for a shared file.
• If upload sees the flag on and merge sees it off, keys stay open on several sheets but duplicates count per row. Each sheet then keeps its own duplicate rows.
• Simple fix: for BULK_IMPORT, always use `seenRowKeys` in merge and drop the flag read there. With the flag off, only one sheet is open per file, so the full set equals the row's own keys and nothing changes. The extra lookup query only runs on a duplicate row.

Not blocking, FYI: the row count is still read, add 1, write back, so parallel uploads can slip past the row limit. That's already on main, and we'll fix it separately with an atomic increment.

Also please open the main version separately when it's ready. This one targets staging only.
