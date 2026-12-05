# Updating

> **Status today:** The program can check for a new version when you press **Check for updates** under **i** (About). It asks GitHub which version is the latest. This happens only when you press the button, and your API Token is not sent. The program does not download or install anything itself, and it never looks for new versions by itself. Automatic updates are not planned.

## How to update now

1. Press **i** at the top right (About), and choose **Check for updates**. If it says "Version … is out", choose **Open the release**: the release page opens in your browser.
2. Download `Huginn-Muninn-<version>.zip` from the release page, and open it.
3. Close the program completely: choose **Quit** in the menu at the raven icon (or ⌘Q).
4. Drag **Huginn and Muninn** to Applications, and choose **Replace**.
5. Open the program again.

The old version is replaced. Your history, your settings and your API Token stay where they are. Replacing the application does not touch the database or the keychain.

If it says "You have the latest version", there is nothing to do. If it says "Could not check for updates right now", there was no connection, or GitHub has had too many questions from your address in the last hour. Try again later, or choose **Open the release** and look for yourself.

## The database is upgraded on first start

Version 1.1.0 upgrades the local database by itself the first time it starts. Nothing is lost: your API Token becomes connection 1 with all your choices.

The figures per subdomain in Visitors and Attacks and the errors and cache in Health arrive during the first while after the update: they are fetched at the slow pace after the other figures, about 30 days back. Until then **–** is shown, which means "not fetched yet", not 0.

Afterwards version 1.0.0 cannot open the database. It says "The local database is from a newer version of the program (schema 21)." and leaves the file alone.

**Might you want to go back to 1.0.0?** Then take a copy of the database file `huginn-muninn.sqlite` before you open the new version for the first time. The program must be closed while you copy. Where the file is, is in [Data and history](70-data.md).

Version 1.2.0 does not change the database: it uses the same schema (21) as 1.1.0.

## If the database is newer than the program

If you open an older version of the program after having run a newer one, the program says "The local database is from a newer version of the program". Then you need to go back to the newer version; the file is not touched.

## Which version do I have?

The **i** button at the top right (**About Huginn and Muninn**) shows the version. It is also shown at the bottom right of the window. Releases are listed in `CHANGELOG.md` in the source code.
