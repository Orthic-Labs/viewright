# Report: ViewRight's Rust tests are now Go tests

2 January 2027. Adrian: "i want zero rust tests in your app with a full report".

## Result

| | Before (`54a5845d`) | Now |
|---|---|---|
| Rust tests | 82, in 34 files | **0** |
| Go tests for the same rules | 0 | 73 |
| Rust test compile in each build | 4 of the 5 Rust parts | none |
| Full rule check on the Mac | | 15 s, no window |

81 of the 82 were ported. One was not; see "The one not ported".

**Time this takes off a build.** With everything else already built, compiling the Rust tests cost 23 s for the app, 16 s for the document part, 6 to 15 s for the private entry and 5 s for the command-line tool (Dell, 1 and 2 January). A cold build costs more; I did not measure one.

## Where your rule was breached

| When | What | Tests | Who |
|---|---|---|---|
| 22 Dec | The command-line tool came with Rust tests | 2 | ViewRight |
| 23 Dec, 18:23 | Tests deleted in November were put back, in Rust | 12 | ViewRight |
| 23 Dec, 23:21 | The 65 Rust journeys became Go. The 14 above stayed in Rust | | ViewRight |
| 27 Dec | Two more, one with a fix and one with new checks | 2 | ViewRight |
| 1 Jan, 06:24 | The fix for old script tabs came with Rust tests | 3 | ViewRight, this chat |
| 1 Jan, 17:07 | The document part moved here from RightKit with its tests (#417) | 63 | Moved as it was |

## Why

1. **The shared rule said the opposite.** On 23 December RightKit's test standard (rule D7, commit `d163367647`) was rewritten after you lifted the ban on unit tests. It added that a unit test "stands beside the code it tests, in that code's language". Your words that day say nothing about language. For a Rust app, that sentence means Rust tests.
2. **ViewRight's own rule was too narrow.** It said "QA code is written in Go only". That was read as journeys, so journeys moved to Go and the rest did not.
3. **Your instruction was never recorded.** I found no "Go, not Rust" decision in `orthic/OWNER-DECISIONS.md`, and no message with those words in this Dell's chats. It may have been said on the Mac.
4. **Nothing checked.** Gate compiled and ran the Rust tests without complaint.
5. **I should have asked.** I added three on 1 January and accepted 63 with #417 without questioning the language.

## How it works now

- `viewright-dev --engine` opens no window. It reads a question, calls the app's real code and prints the answer. It is part of the private test program and is never shipped.
- The Go tests in `qa/go/engine` hold every case and every expected result.
- They use the app's real parts: real files, real store, real file permissions, and the same link rule the app uses. The old tests used stand-ins for several of these. One is left: the folder watch reports to the test, because the app's own reporter needs a window.
- They need the built app. Without it, 70 of the 73 skip themselves, so a build alone does not run them. The test runner does, and it counts a skipped test as not passed.
- Three now check more than before: the folder watch is checked with a real change to a file, the redirect test counts the requests the other server gets, and the camera test reads a real picture file.

## So it cannot happen again

- ViewRight's quick check refuses a Rust test, a Rust test folder or a package only tests need. I put one in to check, and it was refused.
- Gate 0.6.48-dev.5 refuses them too, in every app.
- `docs/TESTING.md` and ViewRight's agent rules now say every test is Go.
- RightKit's rule D7 needs the same correction, or the next agent will read it again.

## Proof the Go tests catch real faults

I put 39 faults into a copy of the app on the Mac, in two rounds: opening files it should refuse, losing a save conflict, allowing a private address, and so on. **38 were caught.** The other one landed in the saving of text files, which no rule test covers and no Rust test covered either. A journey covers part of it (`TestRefusedTextSaveKeepsThePreviousFileAndTheEdit`).

## The one not ported

`a_backend_without_checked_saves_refuses_a_digest` tested what happens if a part of the app cannot check a save for outside changes. Only a stand-in made for that test could be in that state. I removed the default it tested, so such a part no longer compiles.

## For your review

Two things in the app's own code are there for the tests:

1. `src-tauri/src/engine.rs` names eight of the app's own decisions so that the private test program can ask for them. It holds no logic.
2. `RemoteImages::with_address_policy` lets the redirect test serve a picture from this computer. The app always uses the strict setting, and a test checks that. If you want this option gone, the redirect test goes with it.

Some other functions are now visible outside their own file. The app uses all of those itself.

## Independent review

A separate reviewer compared every old test with its replacement on `e6213186` and blocked it. It found no Rust test left and no change in how the app behaves, but 12 checks that were dropped or weaker, a copy of the link rule in the test entry, and mistakes in this report. Fixed since:

- the link tests now ask the app's own rule;
- malformed digests, empty camera details, refused folder watches, the command-line tool's output and the stored terms are checked as strictly as before;
- this report.

Left as it is: "the disk was never asked" is shown by the kind of refusal, not by watching the disk. The old stand-ins could watch; the real parts cannot.

## Every test, before and after

`dw` is `document-workspace/src`.

| Rust file | Rust test | Go test |
|---|---|---|
| `cli/src/main.rs` | `the_printed_contract_is_the_published_one` | `TestCommandLineToolPrintsThePublishedContract` |
| `cli/src/main.rs` | `info_describes_a_file_and_refuses_what_is_not_one` | `TestCommandLineToolDescribesAFileAndRefusesWhatIsNotOne` |
| `dw/docs_backend.rs` | `a_stale_binary_save_is_a_conflict_and_keeps_the_newer_bytes` | `TestStaleBinarySaveIsAConflictAndKeepsTheNewerBytes` |
| `dw/docs_backend.rs` | `an_unchecked_binary_save_overwrites_a_file_changed_outside` | `TestSaveWithoutADigestOverwritesAFileChangedOutside` |
| `dw/docs_backend.rs` | `a_checked_save_over_a_large_binary_document_is_not_a_false_conflict` | `TestCheckedSaveOverALargeDocumentIsNotAFalseConflict` |
| `dw/docs_backend.rs` | `a_save_request_carries_the_digest_of_the_opened_file` | `TestSaveRequestCarriesTheDigestOfTheOpenedFile` |
| `dw/document_io.rs` | `network_paths_are_refused_before_the_disk_and_local_links_still_open` | `TestNetworkLinksAreRefusedBeforeTheDiskAndLocalLinksOpen` |
| `dw/document_io.rs` | `without_a_source_only_a_local_document_opens` | `TestTypedPathOpensOnlyALocalDocument` |
| `dw/document_io.rs` | `text_containment_accepts_below_and_refuses_climbing` | `TestTextContainmentAcceptsBelowAndRefusesClimbing` |
| `dw/document_io.rs` | `natural_order_compares_digit_runs_numerically` | `TestNaturalOrderComparesNumbersByValue` |
| `dw/document_io.rs` | `hex_path_header_round_trips` | `TestPathInASaveHeaderIsHexText` |
| `dw/document_io.rs` | `a_link_opens_a_document_of_the_same_site_and_nothing_outside_it` | `TestLinkOpensADocumentOfTheSameSiteAndNothingOutsideIt` |
| `dw/document_io.rs` | `a_link_from_a_document_that_is_not_open_grants_nothing` | `TestLinkFromADocumentThatIsNotOpenGrantsNothing` |
| `dw/document_io.rs` | `a_page_in_the_sandboxed_preview_can_open_nothing` | `TestPageInTheSandboxedPreviewCanOpenNothing` |
| `dw/documents.rs` | `a_backend_without_checked_saves_refuses_a_digest` | none: see "The one not ported" |
| `dw/error.rs` | `broker_error_classifies_by_message` | `TestBrokerMessagesBecomeTheirErrorCode` |
| `dw/error.rs` | `serializes_with_code_and_message` | `TestBrokerMessagesBecomeTheirErrorCode` |
| `dw/explorer.rs` | `a_pinned_network_folder_opens_what_is_below_it_and_unpins_by_text` | `TestPinnedNetworkFolderOpensWhatIsBelowItAndUnpinsByText` |
| `dw/explorer.rs` | `a_pin_behind_a_new_link_to_another_computer_is_left_out` | `TestPinBehindANewLinkToAnotherComputerIsLeftOut` |
| `dw/explorer.rs` | `a_search_of_an_unopened_network_folder_is_refused_before_the_disk` | `TestSearchOfAnUnopenedNetworkFolderIsRefusedBeforeTheDisk` |
| `dw/explorer.rs` | `a_local_folder_is_searched_without_asking_the_host_for_a_file` | `TestLocalFolderIsSearched` |
| `dw/explorer.rs` | `an_unopened_network_file_is_not_authorized_for_reading_before_the_disk` | `TestUnopenedNetworkFileIsNotReadableAndNotAskedFor` |
| `dw/explorer.rs` | `a_folder_swapped_for_a_link_after_the_listing_opens_as_the_file_it_leads_to` | `TestFolderSwappedForALinkOpensAsTheFileItLeadsTo` |
| `dw/explorer.rs` | `unopened_network_paths_are_refused_before_the_disk` | `TestUnopenedNetworkPathsAreRefusedBeforeTheDisk` |
| `dw/explorer.rs` | `the_folders_of_a_granted_network_file_pass_the_text_check` | `TestFoldersOfAGrantedNetworkFileAreOpen` |
| `dw/explorer.rs` | `the_users_own_folders_on_a_share_pass_with_what_they_hold` | `TestUsersOwnFoldersOnAShareAreOpenWithWhatTheyHold` |
| `dw/explorer.rs` | `an_entry_of_a_mapped_drive_keeps_the_drive` | `TestMappedDriveKeepsItsLetter` |
| `dw/explorer.rs` | `a_link_to_an_unopened_share_is_listed_but_leads_nowhere` | `TestLinkToAnUnopenedShareIsListedButLeadsNowhere` |
| `dw/explorer.rs` | `a_local_folder_lists_as_before` | `TestLocalFolderListsFoldersThenFilesWithTheirKind` |
| `dw/explorer_tests.rs` | `symlinked_entries_escaping_dir_are_dropped_from_the_listing` | `TestLinksThatLeaveTheFolderAreNotListed` |
| `dw/explorer_tests.rs` | `a_folder_link_that_leaves_the_folder_or_points_above_it_is_left_out` | `TestLinksThatLeaveTheFolderAreNotListed` |
| `dw/explorer_tests.rs` | `a_plain_entry_carries_the_path_type_and_size_that_resolving_it_gives` | `TestListedEntryCarriesItsRealPathAndSize` |
| `dw/explorer_tests.rs` | `names_that_differ_only_by_case_are_listed_as_the_disk_holds_them` | `TestNamesThatDifferOnlyByCaseAreListedAsTheDiskHoldsThem` |
| `dw/folder_search.rs` | `a_hit_on_a_mapped_drive_keeps_the_drive` | `TestMappedDriveKeepsItsLetter` |
| `dw/folder_search.rs` | `dense_8mib_line_streams_with_bounded_work_and_cancellation` | `TestDenseLineIsSearchedWithBoundedWorkAndStops` |
| `dw/folder_search.rs` | `window_enforces_max_shown_chars_for_long_literal_and_unicode_regex` | `TestShownLineIsCutAt240CharactersAroundTheMatch` |
| `dw/image_decode.rs` | `fit_keeps_aspect_and_never_upscales` | `TestPictureFitKeepsItsShapeAndNeverGrows` |
| `dw/image_exif.rs` | `exposure_and_date_format` | `TestCameraDetailsShowExposureAndDate` |
| `dw/image_exif.rs` | `hostile_bytes_read_as_nothing` | `TestBrokenCameraDetailsReadAsNothing` |
| `dw/image_external.rs` | `only_pictures_leave_for_another_program` | `TestOnlyPicturesLeaveForAnotherProgram` |
| `dw/image_system_macos.rs` | `a_tiff_decodes_to_png_through_the_system` | `TestTiffDecodesToPngThroughTheSystem` |
| `dw/library.rs` | `recent_limit_is_clamped` | `TestRecentLimitStaysBetweenOneAndFifty` |
| `dw/markdown_index.rs` | `indexes_markdown_beside_the_document_and_skips_build_folders` | `TestMarkdownIndexSkipsBuildFolders` |
| `dw/markdown_index.rs` | `a_folder_named_like_a_build_folder_can_itself_be_opened` | `TestFolderNamedLikeABuildFolderCanItselfBeOpened` |
| `dw/markdown_index.rs` | `an_unreadable_subfolder_does_not_empty_the_index` | `TestUnreadableSubfolderDoesNotEmptyTheIndex` |
| `dw/markdown_resources.rs` | `rollback_refuses_a_changed_file_and_consumes_authority` | `TestUndoOfAPastedPictureRefusesAChangedFileAndWorksOnce` |
| `dw/markdown_resources.rs` | `symlink_asset_folder_escape_is_rejected` | `TestPictureFolderThatIsALinkElsewhereIsRefused` |
| `dw/markdown_resources.rs` | `one_inspection_returns_no_more_text_than_its_budget` | `TestOneInspectionReturnsNoMoreTextThanItsLimit` |
| `dw/markdown_resources.rs` | `a_handler_after_a_slash_and_an_encoded_script_link_are_refused` | `TestSvgWithAScriptIsRefused` |
| `dw/remote_images/tests.rs` | `never_connects_to_a_private_address` | `TestRemotePictureIsNeverFetchedFromAPrivateAddress` |
| `dw/remote_images/tests.rs` | `refuses_redirects_to_another_origin_and_redirect_loops` | `TestRemotePictureDoesNotFollowARedirectToAnotherServer` |
| `dw/settings.rs` | `settings_round_trip_with_revision` | `TestSettingsAreReadBackWithTheirRevision` |
| `dw/settings.rs` | `missing_data_dir_is_an_error` | `TestSettingsWithoutADataFolderAreAnError` |
| `dw/settings.rs` | `explorer_record_round_trips` | `TestExplorerRecordIsReadBack` |
| `dw/settings.rs` | `in_app_folder_writes_directly_into_the_app_folder` | `TestSettingsLieDirectlyInTheAppFolder` |
| `dw/store.rs` | `saving_view_state_keeps_the_recent_list_at_its_cap` | `TestRecentListKeepsAtMost200` |
| `dw/store.rs` | `open_never_falls_back_to_memory_and_purge_reports_incomplete` | `TestUnreadableStoreIsMovedAsideWholeAndReplacedOnDisk`, `TestStoreThatCannotBeOpenedIsAnErrorAndStaysUntouched`, `TestPurgeSaysWhenPathsMayRemain` |
| `dw/tauri_host/dialogs.rs` | `a_network_path_the_app_did_not_write_is_refused_before_the_disk_is_asked` | `TestNetworkPathsThePageNamesAreRefusedBeforeTheDisk` |
| `dw/tauri_host/document_stream.rs` | `an_image_that_opens_also_streams` | `TestDocumentThatOpensAlsoStreams` |
| `dw/tauri_host/html_assets.rs` | `an_unopened_network_document_is_refused_before_the_disk_is_asked` | `TestNetworkPathsThePageNamesAreRefusedBeforeTheDisk` |
| `dw/tauri_host/html_assets.rs` | `a_chosen_site_root_must_hold_the_open_document` | `TestChosenSiteFolderMustHoldTheOpenDocument` |
| `dw/tauri_host/menu.rs` | `accelerators_spell_the_replayed_keys` | `TestMenuShowsTheKeysThePageHandles` |
| `dw/tauri_host/pdf_adapter.rs` | `an_ungranted_pdf_is_named_as_not_readable` | `TestPdfThatIsNotOpenIsNamedAsNotReadable` |
| `dw/watch.rs` | `unwatch_by_the_display_string_stops_the_watch` | `TestFolderWatchReportsAChangeAndStopsByTheShownPath` |
| `document-workspace/tests/command_list.rs` | `the_published_list_is_the_command_set` | `TestPublishedCommandListNamesEveryCommand` |
| `src/commands/file_associations.rs` | `spec_covers_every_format_and_passes_the_shell_validation` | `TestEveryFormatHasAFileType` |
| `src/commands/file_associations.rs` | `markdown_group_carries_both_markdown_utis_and_mdx_its_own` | `TestEveryFormatHasAFileType` |
| `src/legal_host.rs` | `an_acceptance_from_older_settings_is_kept_for_the_shipped_documents` | `TestTermsAcceptedInAnOlderVersionAreKeptOnlyForTheShippedOnes` |
| `src/legal_host.rs` | `an_acceptance_of_other_documents_or_without_a_basis_is_asked_again` | `TestTermsAcceptedInAnOlderVersionAreKeptOnlyForTheShippedOnes` |
| `src/lib.rs` | `broker_links_from_the_html_preview_open_externally_and_never_navigate` | `TestLinksFromAPageLeaveForTheSystemOrAreBlocked` |
| `src/lib.rs` | `the_preview_origin_and_the_app_bundle_load_in_place` | `TestLinksFromAPageLeaveForTheSystemOrAreBlocked` |
| `src/lib.rs` | `other_web_links_leave_for_the_system_handler_and_other_schemes_are_refused` | `TestLinksFromAPageLeaveForTheSystemOrAreBlocked` |
| `src/lib.rs` | `the_main_window_runs_only_its_own_scripts_and_can_frame_previews` | `TestMainWindowRunsOnlyItsOwnScriptsAndCanFramePreviews` |
| `src/preview_protocol.rs` | `the_store_holds_the_preset_for_this_apps_site_scheme` | `TestPreviewsAreServedUnderTheSharedPolicies` |
| `src/preview_protocol.rs` | `only_the_main_window_may_register_or_revoke` | `TestOnlyTheMainWindowMayRegisterAPreview` |
| `src/saved_tabs.rs` | `a_script_tab_goes_and_the_last_document_left_opens` | `TestSavedScriptTabsAreForgotten` |
| `src/saved_tabs.rs` | `the_open_document_stays_open_and_the_order_is_kept` | `TestSavedScriptTabsAreForgotten` |
| `src/saved_tabs.rs` | `script_tabs_alone_leave_nothing` | `TestSavedScriptTabsAreForgotten` |
| `src/settings_host.rs` | `the_key_list_matches_the_renderer_defaults` | `TestSettingsKeysMatchThePage` |
| `src/site_root.rs` | `viewrights_marker_file_decides_the_site_root` | `TestMarkerFileDecidesTheSiteFolder` |
| `src/webview2_env.rs` | `default_background_formats_opaque_paper_aarrggbb` | `TestWindowStartsInOpaquePaper` |
| `viewright-dev/src/main.rs` | `open_command_is_registered_and_names_are_unique_and_exposable` | `TestTestEntryRegistersEachCommandOnceUnderAnAllowedName` |
