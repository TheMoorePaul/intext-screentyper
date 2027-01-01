// The whole native side: open a window that shows the web app, enable the plugins the app uses (system file dialogs, file
// reading/writing, remembered folder access), and one small command of its own for the macOS Dock icon. Everything else lives in
// the web code.

// Show the accent-colored app icon in the macOS Dock while InText runs. png: the icon as PNG bytes, drawn by the web code
// (src/icon.js); empty bytes put the app's own icon back. macOS forgets this when the app quits, so the installed icon is never
// changed. AppKit may only be touched from the main thread, hence run_on_main_thread.
#[cfg(target_os = "macos")]
#[tauri::command]
fn set_dock_icon(app: tauri::AppHandle, png: Vec<u8>) -> Result<(), String> {
    app.run_on_main_thread(move || unsafe {
        use objc::runtime::Object;
        use objc::{class, msg_send, sel, sel_impl};
        let ns_app: *mut Object = msg_send![class!(NSApplication), sharedApplication];
        if png.is_empty() {
            let nil: *mut Object = std::ptr::null_mut();
            let _: () = msg_send![ns_app, setApplicationIconImage: nil];
            return;
        }
        let data: *mut Object = msg_send![class!(NSData), dataWithBytes: png.as_ptr() length: png.len()];
        let image: *mut Object = msg_send![class!(NSImage), alloc];
        let image: *mut Object = msg_send![image, initWithData: data];
        if !image.is_null() {
            let _: () = msg_send![ns_app, setApplicationIconImage: image];
            let _: () = msg_send![image, release]; // the application keeps its own reference
        }
    })
    .map_err(|e| e.to_string())
}

// Other platforms have no Dock; the web code changes the window icon there instead. Kept so the command always exists.
#[cfg(not(target_os = "macos"))]
#[tauri::command]
fn set_dock_icon(_png: Vec<u8>) -> Result<(), String> {
    Ok(())
}

// ---- Email a file (Export > Email PDF) ----
// Opens a new message in the computer's default email app with the file attached. A mailto: link can't carry attachments, so
// each system's own way is used: the macOS sharing service, Simple MAPI on Windows when a desktop mail app that supports it is the
// default (otherwise a new email plus the PDF selected in Explorer, to drag in), xdg-email on Linux. Answers "attached" or "manual". An error comes back when there is no email app that can do it; the app then offers to
// save the PDF instead.
#[tauri::command]
async fn email_file(app: tauri::AppHandle, path: String, subject: String, body: String) -> Result<String, String> {
    // Only a file of InText's own may be attached (the PDF it just saved): never anything else on the computer
    let p = ours(&app, &path).ok_or_else(|| "InText only attaches its own files.".to_string())?;
    compose(app, p.to_string_lossy().to_string(), subject, body)
}

// macOS: the system sharing service for Mail, which attaches the file the way the Share menu does
#[cfg(target_os = "macos")]
fn compose(app: tauri::AppHandle, path: String, subject: String, body: String) -> Result<String, String> {
    let (tx, rx) = std::sync::mpsc::channel::<Result<String, String>>();
    // AppKit only from the main thread; this command itself runs on a worker thread, so waiting here is safe
    app.run_on_main_thread(move || unsafe {
        use objc::runtime::{Object, BOOL, NO};
        use objc::{class, msg_send, sel, sel_impl};
        let ns = |s: &str| -> *mut Object {
            let c = std::ffi::CString::new(s.replace('\0', "")).unwrap_or_default();
            msg_send![class!(NSString), stringWithUTF8String: c.as_ptr()]
        };
        // "Compose email" goes to whichever app is set as the default email reader (Mail, Outlook, Spark ...)
        let svc: *mut Object = msg_send![class!(NSSharingService), sharingServiceNamed: ns("com.apple.share.Mail.compose")];
        if svc.is_null() {
            let _ = tx.send(Err("No email app is set up on this Mac.".into()));
            return;
        }
        let url: *mut Object = msg_send![class!(NSURL), fileURLWithPath: ns(&path)];
        let objs = [ns(&body), url];
        let items: *mut Object = msg_send![class!(NSArray), arrayWithObjects: objs.as_ptr() count: objs.len()];
        let _: () = msg_send![svc, setSubject: ns(&subject)];
        let can: BOOL = msg_send![svc, canPerformWithItems: items];
        if can == NO {
            let _ = tx.send(Err("The default email app can't take attachments from other apps.".into()));
            return;
        }
        let _: () = msg_send![svc, performWithItems: items];
        let _ = tx.send(Ok("attached".into()));
    })
    .map_err(|e| e.to_string())?;
    rx.recv().map_err(|e| e.to_string())?
}

// Windows: Simple MAPI (Outlook, Thunderbird and other desktop mail apps), loaded at run time so InText starts even where
// there is none; otherwise a new email, plus the PDF selected in Explorer to drag in ("manual")
#[cfg(target_os = "windows")]
fn compose(app: tauri::AppHandle, path: String, subject: String, body: String) -> Result<String, String> {
    use std::ffi::c_void;
    use std::os::windows::process::CommandExt;
    use tauri::Manager;
    const NO_WINDOW: u32 = 0x0800_0000; // CREATE_NO_WINDOW: no console flashes for the helper commands

    // Which app opens email links for this user (the choice in Settings > Default apps), e.g. "Outlook.URL.mailto.15" for classic
    // Outlook, "Thunderbird.Url.mailto", or the new Outlook's / Mail app's own id.
    let prog = std::process::Command::new("reg")
        .args(["query", "HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\mailto\\UserChoice", "/v", "ProgId"])
        .creation_flags(NO_WINDOW).output().ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).to_string()).unwrap_or_default()
        .lines().find(|l| l.contains("REG_SZ")).map(|l| l.split("REG_SZ").nth(1).unwrap_or("").trim().to_lowercase()).unwrap_or_default();
    let parent = app.get_webview_window("main").and_then(|w| w.hwnd().ok()).map(|h| h.0 as usize).unwrap_or(0);

    // 1. Desktop mail apps that take attachments through Simple MAPI: hand the PDF straight to a new message.
    let mapi_app = ["outlook.url", "thunderbird", "em client", "emclient", "mailbird", "postbox", "seamonkey"].iter().any(|k| prog.contains(k));
    if mapi_app {
        #[repr(C)]
        struct MapiFileDescW { reserved: u32, flags: u32, position: u32, path_name: *const u16, file_name: *const u16, file_type: *mut c_void }
        #[repr(C)]
        struct MapiMessageW {
            reserved: u32, subject: *const u16, note_text: *const u16, message_type: *const u16, date_received: *const u16,
            conversation_id: *const u16, flags: u32, originator: *mut c_void, recip_count: u32, recips: *mut c_void,
            file_count: u32, files: *mut MapiFileDescW,
        }
        type SendMailW = unsafe extern "system" fn(usize, usize, *mut MapiMessageW, u32, u32) -> u32;
        #[link(name = "kernel32")]
        extern "system" {
            fn LoadLibraryW(name: *const u16) -> *mut c_void;
            fn GetProcAddress(module: *mut c_void, name: *const u8) -> *mut c_void;
        }
        let wide = |s: &str| -> Vec<u16> { s.encode_utf16().chain(std::iter::once(0)).collect() };
        // The compose window belongs in front of InText, so it is given InText's window as its parent (see `parent` above)
        let (tx, rx) = std::sync::mpsc::channel::<u32>();
        let (p2, s2, b2) = (path.clone(), subject.clone(), body.clone());
        // MAPISendMail waits until the compose window is closed, so it runs on its own thread: a quick failure is reported,
        // a slow answer means the window is up.
        std::thread::spawn(move || unsafe {
            let dll = LoadLibraryW(wide("mapi32.dll").as_ptr());
            if dll.is_null() { let _ = tx.send(u32::MAX); return; }
            let f = GetProcAddress(dll, b"MAPISendMailW\0".as_ptr());
            if f.is_null() { let _ = tx.send(u32::MAX); return; }
            let send: SendMailW = std::mem::transmute(f);
            let name = std::path::Path::new(&p2).file_name().and_then(|x| x.to_str()).unwrap_or("script.pdf").to_string();
            let (p, n, s, b) = (wide(&p2), wide(&name), wide(&s2), wide(&b2));
            let mut file = MapiFileDescW { reserved: 0, flags: 0, position: u32::MAX, path_name: p.as_ptr(), file_name: n.as_ptr(), file_type: std::ptr::null_mut() };
            let mut msg = MapiMessageW {
                reserved: 0, subject: s.as_ptr(), note_text: b.as_ptr(), message_type: std::ptr::null(), date_received: std::ptr::null(),
                conversation_id: std::ptr::null(), flags: 0, originator: std::ptr::null_mut(), recip_count: 0, recips: std::ptr::null_mut(),
                file_count: 1, files: &mut file,
            };
            // MAPI_LOGON_UI | MAPI_DIALOG: let the mail app sign in if it needs to, and show the message for editing
            let _ = tx.send(send(parent, 0, &mut msg, 0x1 | 0x8, 0));
        });
        match rx.recv_timeout(std::time::Duration::from_secs(5)) {
            Ok(0) | Ok(1) => return Ok("attached".into()),       // sent / closed by the writer (MAPI_USER_ABORT)
            Err(_) => return Ok("attached".into()),              // still open: the compose window is up
            Ok(_) => {}                                           // MAPI refused: try the Share panel
        }
    }

    // 2. Everything else (the new Outlook, the Mail app, Gmail in a browser ...): the Windows Share panel with the PDF in it. Picking
    //    Outlook or Mail there opens a new message with the file attached.
    if share_file(&app, parent, &path, &subject).is_ok() {
        return Ok("shared".into());
    }

    // 3. Last resort: a new email in the default mail app (mailto: carries the subject and the note, not the file), and an Explorer
    //    window with the PDF selected, ready to drag into it.
    let note = format!("{body}\n\n(Attach the PDF from the folder that just opened.)");
    let url = format!("mailto:?subject={}&body={}", pct(&subject), pct(&note));
    // url.dll's FileProtocolHandler opens a link with its default app, with no command line parsing in between
    let mail = std::process::Command::new("rundll32").args(["url.dll,FileProtocolHandler", &url]).creation_flags(NO_WINDOW).spawn();
    let _ = std::process::Command::new("explorer").raw_arg(format!("/select,\"{path}\"")).spawn();
    match mail {
        Ok(_) => Ok("manual".into()),
        Err(e) => Err(format!("Couldn't open the email app: {e}")),
    }
}

// The Windows Share panel (the same one File Explorer's Share button opens), holding one file. It must be shown from the window's own
// thread, so it is set up there; the file is looked up first, on this worker thread, because that is an async Windows call.
#[cfg(target_os = "windows")]
fn share_file(app: &tauri::AppHandle, parent: usize, path: &str, title: &str) -> Result<(), String> {
    use windows::core::{factory, Interface, HSTRING};
    use windows::ApplicationModel::DataTransfer::{DataRequestedEventArgs, DataTransferManager};
    use windows::Foundation::Collections::IIterable;
    use windows::Foundation::TypedEventHandler;
    use windows::Storage::{IStorageItem, StorageFile};
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::Shell::IDataTransferManagerInterop;
    if parent == 0 {
        return Err("no window".into());
    }
    // A Windows file object can be used from any thread (StorageFile is "agile"), but the Rust bindings don't mark it as such, so
    // it is carried to the window's thread and into the handler in this small wrapper.
    struct Agile(IStorageItem);
    unsafe impl Send for Agile {}
    // A method call, not `item.0`: closures capture only the fields they touch (Rust 2021), so `item.0` would capture the
    // bare IStorageItem and lose the Send wrapper. Calling a method makes the closure take the whole Agile.
    impl Agile { fn get(&self) -> IStorageItem { self.0.clone() } }
    let item = Agile(
        StorageFile::GetFileFromPathAsync(&HSTRING::from(path))
            .and_then(|op| op.get())
            .and_then(|f| f.cast::<IStorageItem>())
            .map_err(|e| e.to_string())?,
    );
    let (title, path) = (title.to_string(), path.to_string());
    let (tx, rx) = std::sync::mpsc::channel::<Result<(), String>>();
    app.run_on_main_thread(move || {
        let run = || -> windows::core::Result<()> {
            let hwnd = HWND(parent as *mut std::ffi::c_void);
            let interop = factory::<DataTransferManager, IDataTransferManagerInterop>()?;
            let manager: DataTransferManager = unsafe { interop.GetForWindow(hwnd)? };
            let name = std::path::Path::new(&path).file_name().and_then(|n| n.to_str()).unwrap_or("Screenplay.pdf").to_string();
            // One handler at a time: the one from the previous share would otherwise hand over the earlier PDF as well
            static LAST: std::sync::Mutex<Option<windows::Foundation::EventRegistrationToken>> = std::sync::Mutex::new(None);
            if let Some(old) = LAST.lock().ok().and_then(|mut l| l.take()) {
                let _ = manager.RemoveDataRequested(old);
            }
            // Windows asks for the content when the panel opens; the handler gives it the title and the file
            let token = manager.DataRequested(&TypedEventHandler::new(
                move |_: &Option<DataTransferManager>, args: &Option<DataRequestedEventArgs>| {
                    if let Some(args) = args {
                        let data = args.Request()?.Data()?;
                        data.Properties()?.SetTitle(&HSTRING::from(title.as_str()))?;
                        data.Properties()?.SetDescription(&HSTRING::from(name.as_str()))?;
                        let items = IIterable::<IStorageItem>::try_from(vec![Some(item.get())])?;
                        data.SetStorageItemsReadOnly(&items)?;
                    }
                    Ok(())
                },
            ))?;
            if let Ok(mut l) = LAST.lock() {
                *l = Some(token);
            }
            unsafe { interop.ShowShareUIForWindow(hwnd) }
        };
        let _ = tx.send(run().map_err(|e| e.to_string()));
    })
    .map_err(|e| e.to_string())?;
    rx.recv().map_err(|e| e.to_string())?
}

// Linux: xdg-email, which hands the attachment to the default mail app
#[cfg(target_os = "linux")]
fn compose(_app: tauri::AppHandle, path: String, subject: String, body: String) -> Result<String, String> {
    match std::process::Command::new("xdg-email").args(["--subject", &subject, "--body", &body, "--attach", &path]).status() {
        Ok(s) if s.success() => Ok("attached".into()),
        Ok(_) => Err("The default email app couldn't open a new message.".into()),
        Err(_) => Err("xdg-email isn't installed, so InText can't reach the email app.".into()),
    }
}

// Phones: there's no way to hand a file to an email app from here yet, so this says so and the app offers to save the PDF
// instead (main.js emailPdf)
#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
fn compose(_app: tauri::AppHandle, _path: String, _subject: String, _body: String) -> Result<String, String> {
    Err("Emailing files isn't supported here.".into())
}

// Is this path one of InText's to manage? Something inside a binder (a folder above it holds .binder, or the .intext of an earlier
// version) but not the binder folder itself, or inside Documents/InText or the app's own folders. Returns the real path (links
// resolved, so a shortcut can't point it elsewhere), or None. Native commands that act on a path the page gives them check it.
fn ours(app: &tauri::AppHandle, path: &str) -> Option<std::path::PathBuf> {
    use tauri::Manager;
    let p = std::fs::canonicalize(path).ok()?;
    let under = |root: Option<std::path::PathBuf>| root.and_then(|r| std::fs::canonicalize(r).ok()).is_some_and(|r| p.starts_with(&r) && p != r);
    let paths = app.path();
    // (and the spelling languages from Settings › Spelling › Global dictionary, in the configuration folder's dictionaries/,
    // and the profiles from Settings › Profile, in its profiles/)
    let in_app_folders = under(paths.document_dir().ok().map(|d| d.join("InText")))
        || under(paths.app_config_dir().ok().map(|d| d.join(".binder")))
        || under(paths.app_config_dir().ok().map(|d| d.join("dictionaries")))
        || under(paths.app_config_dir().ok().map(|d| d.join("profiles")));
    // Android: loose screenplays live in the shared Documents/InText folder (see ANDROID_STORAGE in src/native.js)
    #[cfg(target_os = "android")]
    let in_app_folders = in_app_folders || under(Some(std::path::PathBuf::from("/storage/emulated/0/Documents/InText")));
    let in_binder = p.ancestors().skip(1).any(|a| a.join(".binder").is_dir() || a.join(".intext").is_dir());
    // Inside a Bible (a folder holding .bible): its notes, its character cards and its backups, but never a whole Binder in it
    // (a folder holding .binder), and never the Bible itself (skip(1): only what's inside one)
    let in_bible = p.ancestors().skip(1).any(|a| a.join(".bible").is_dir()) && !p.join(".binder").is_dir();
    (in_app_folders || in_binder || in_bible).then_some(p)
}

// ---- Moving files to the Trash / Recycle Bin ----
// The only way InText removes a file or folder: it is never deleted for good, only moved to the system's Trash (macOS, Linux) or
// Recycle Bin (Windows), where it can be restored. As a safeguard the command only accepts paths that are InText's to manage:
// something inside a binder (a folder holding a .binder folder) but not the binder itself, or inside Documents/InText or the
// app's own data folders. Anything else is refused, whatever the page asks for.
#[cfg(desktop)]
#[tauri::command]
async fn move_to_trash(app: tauri::AppHandle, path: String) -> Result<(), String> {
    let p = ours(&app, &path).ok_or_else(|| "InText only moves its own files to the Trash.".to_string())?;
    to_system_trash(p).await
}

// Move or Copy to Binder › Move, for a loose screenplay or note that lives outside InText's folders (on the Desktop, say): once
// its copy is safely written into a Binder, the original goes to the Trash / Recycle Bin too, so a move is a move. The one
// exception to "only InText's own files", and a narrow one. All three must hold, whatever the page asks for:
// - it's a file you opened in InText yourself: the Open dialog added it to InText's file scope (kept between sessions by the
//   persisted-scope plugin), so the page can't name some other file
// - it's a screenplay or note by its extension (.fountain, .md, .markdown, .txt), not a folder or anything else
// - its copy exists inside a Binder (ours), and isn't the same file
// Even then it goes to the Trash, never deleted, so it can be put back.
#[cfg(desktop)]
#[tauri::command]
async fn trash_moved_loose(app: tauri::AppHandle, path: String, copy: String) -> Result<(), String> {
    use tauri_plugin_fs::FsExt;
    let refused = || "InText only moves its own files to the Trash.".to_string();
    let p = std::fs::canonicalize(&path).map_err(|_| refused())?;
    let script = p.is_file()
        && p.extension().and_then(|e| e.to_str()).is_some_and(|e| matches!(e.to_ascii_lowercase().as_str(), "fountain" | "md" | "markdown" | "txt"));
    let opened = app.try_fs_scope().is_some_and(|s| s.is_allowed(&p));
    let copied = ours(&app, &copy).is_some_and(|c| c.is_file() && c != p);
    if !(script && opened && copied) {
        return Err(refused());
    }
    to_system_trash(p).await
}

// Phones keep loose screenplays in Documents/InText, which move_to_trash already accepts; anything else stays where it is
#[cfg(not(desktop))]
#[tauri::command]
async fn trash_moved_loose(_path: String, _copy: String) -> Result<(), String> {
    Err("InText only moves its own files to the Trash.".into())
}

// The system's Trash (macOS, Linux) or Recycle Bin (Windows), for a path already checked by the command that asks
#[cfg(desktop)]
async fn to_system_trash(p: std::path::PathBuf) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        #[allow(unused_mut)]
        let mut ctx = trash::TrashContext::default();
        // macOS: the system file manager API, so no "InText wants to control Finder" permission prompt
        #[cfg(target_os = "macos")]
        {
            use trash::macos::{DeleteMethod, TrashContextExtMacos};
            ctx.set_delete_method(DeleteMethod::NsFileManager);
        }
        ctx.delete(&p).map_err(|e| format!("Couldn't move it to the Trash: {e}. Nothing was deleted."))
    })
    .await
    .map_err(|e| e.to_string())?
}

// Phones (Android, iOS) have no system-wide Trash an app can use, so InText keeps its own: the file or folder is moved, never
// deleted, into a "trash" folder inside the Binder's .binder folder (or the central .binder for loose files), under a name that
// starts with the time it was moved, so nothing there is ever overwritten. Restoring is moving it back out.
#[cfg(mobile)]
#[tauri::command]
async fn move_to_trash(app: tauri::AppHandle, path: String) -> Result<(), String> {
    use tauri::Manager;
    let p = ours(&app, &path).ok_or_else(|| "InText only moves its own files to the Trash.".to_string())?;
    let central = app.path().app_config_dir().map_err(|e| e.to_string())?.join(".binder");
    tauri::async_runtime::spawn_blocking(move || {
        let binder = p.ancestors().skip(1).find(|a| a.join(".binder").is_dir()).map(|a| a.join(".binder")).unwrap_or(central);
        let dir = binder.join("trash");
        std::fs::create_dir_all(&dir).map_err(|e| format!("Couldn't make the trash folder: {e}. Nothing was deleted."))?;
        let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
        let name = p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| "item".into());
        let mut dest = dir.join(format!("{secs} {name}"));
        let mut k = 1;
        while dest.exists() {
            k += 1;
            dest = dir.join(format!("{secs}-{k} {name}"));
        }
        std::fs::rename(&p, &dest).map_err(|e| format!("Couldn't move it to the trash: {e}. Nothing was deleted."))
    })
    .await
    .map_err(|e| e.to_string())?
}

// ---- A Binder's Trash: how much of it is there, and emptying it (Binder settings) ----
// The one place InText deletes anything for good: only when the writer asks for it in Binder settings and confirms there (a
// question that says it can't be undone), and only what InText's own Trash holds from inside that Binder. The folder has to be
// a Binder (hold a .binder folder). What happens depends on the system:
// - Windows and Linux: the items in the Recycle Bin / Trash whose original folder is inside the Binder (trash::os_limited);
// - macOS: the Finder's Trash can't be read or emptied item by item by an app, so the count is "not supported" and the panel
//   says to empty it from the Finder;
// - Android, iOS: InText's own trash folder, <binder>/.binder/trash (see move_to_trash).
// binder_trash returns (supported, count); empty_binder_trash returns how many items it removed.
fn binder_root(binder: &str) -> Result<std::path::PathBuf, String> {
    let p = std::fs::canonicalize(binder).map_err(|e| format!("Can't find that Binder: {e}"))?;
    if p.join(".binder").is_dir() { Ok(p) } else { Err("That folder isn't a Binder.".into()) }
}

// A path as plain text to compare with: forward slashes, no trailing slash, and on Windows without the \\?\ prefix that
// canonicalize adds (the Recycle Bin records C:\...) and in lower case (Windows paths ignore case)
#[cfg(any(target_os = "windows", target_os = "linux"))]
fn plain(p: &std::path::Path) -> String {
    let s = p.to_string_lossy().replace('\\', "/");
    let s = match s.strip_prefix("//?/UNC/") {
        Some(r) => format!("//{r}"),
        None => match s.strip_prefix("//?/") { Some(r) => r.to_string(), None => s.clone() },
    };
    #[cfg(target_os = "windows")]
    let s = s.to_lowercase();
    s.trim_end_matches('/').to_string()
}
#[cfg(any(target_os = "windows", target_os = "linux"))]
fn from_binder(root: &std::path::Path) -> Result<Vec<trash::TrashItem>, String> {
    let r = plain(root);
    let inside = format!("{r}/");
    let items = trash::os_limited::list().map_err(|e| format!("Couldn't read the Trash: {e}"))?;
    Ok(items.into_iter().filter(|i| { let o = plain(&i.original_parent); o == r || o.starts_with(&inside) }).collect())
}
#[cfg(any(target_os = "windows", target_os = "linux"))]
fn trash_count(root: &std::path::Path) -> Result<(bool, usize), String> { Ok((true, from_binder(root)?.len())) }
#[cfg(any(target_os = "windows", target_os = "linux"))]
fn trash_empty(root: &std::path::Path) -> Result<usize, String> {
    let items = from_binder(root)?;
    let n = items.len();
    trash::os_limited::purge_all(items).map_err(|e| format!("Couldn't empty the Trash: {e}"))?;
    Ok(n)
}

#[cfg(any(target_os = "android", target_os = "ios"))]
fn trash_count(root: &std::path::Path) -> Result<(bool, usize), String> {
    Ok((true, std::fs::read_dir(root.join(".binder").join("trash")).map(|d| d.count()).unwrap_or(0)))
}
#[cfg(any(target_os = "android", target_os = "ios"))]
fn trash_empty(root: &std::path::Path) -> Result<usize, String> {
    let dir = root.join(".binder").join("trash");
    let mut n = 0;
    if let Ok(entries) = std::fs::read_dir(&dir) {
        for e in entries.flatten() {
            let p = e.path();
            // symlink_metadata: a link is removed itself, never followed out of the trash folder
            let is_dir = std::fs::symlink_metadata(&p).map(|m| m.is_dir()).unwrap_or(false);
            let r = if is_dir { std::fs::remove_dir_all(&p) } else { std::fs::remove_file(&p) };
            r.map_err(|e| format!("Couldn't empty the trash: {e}"))?;
            n += 1;
        }
    }
    Ok(n)
}

#[cfg(not(any(target_os = "windows", target_os = "linux", target_os = "android", target_os = "ios")))]
fn trash_count(_root: &std::path::Path) -> Result<(bool, usize), String> { Ok((false, 0)) }
#[cfg(not(any(target_os = "windows", target_os = "linux", target_os = "android", target_os = "ios")))]
fn trash_empty(_root: &std::path::Path) -> Result<usize, String> { Err("Empty the Trash from the Finder.".into()) }

#[tauri::command]
async fn binder_trash(binder: String) -> Result<(bool, usize), String> {
    tauri::async_runtime::spawn_blocking(move || trash_count(&binder_root(&binder)?)).await.map_err(|e| e.to_string())?
}
#[tauri::command]
async fn empty_binder_trash(binder: String) -> Result<usize, String> {
    tauri::async_runtime::spawn_blocking(move || trash_empty(&binder_root(&binder)?)).await.map_err(|e| e.to_string())?
}

// ---- Saving (writeText in src/native.js) ----
// The page writes the text to a hidden ".Name.fountain.saving" beside the file, through the file access every read and write goes
// through, and finish_save then swaps it in.
//
// In a Binder the whole folder is open to the page. A screenplay opened on its own is the only file there the page may touch, so
// its .saving file has to be allowed too, or it could never be saved. Only for a file the page may already write, and only a
// .saving file beside it.
#[tauri::command]
fn allow_saving(app: tauri::AppHandle, path: String, tmp: String) -> bool {
    use tauri_plugin_fs::FsExt;
    let (p, t) = (std::path::Path::new(&path), std::path::Path::new(&tmp));
    let Some(scope) = app.try_fs_scope() else { return false };
    is_saving(p, t) && scope.is_allowed(p) && scope.allow_file(t).is_ok() && {
        // the check follows links in the folders above (/var is /private/var on a Mac), so the real place is allowed as well
        match (t.parent().and_then(|d| std::fs::canonicalize(d).ok()), t.file_name()) {
            (Some(d), Some(n)) => scope.allow_file(d.join(n)).is_ok(),
            _ => false,
        }
    }
}
// A hidden .saving file in the same folder (its name is cut short when the file's own is as long as the system allows)
fn is_saving(path: &std::path::Path, tmp: &std::path::Path) -> bool {
    let name = tmp.file_name().and_then(|n| n.to_str()).unwrap_or("");
    path.file_name().is_some() && path != tmp && path.parent() == tmp.parent() && name.starts_with('.') && name.ends_with(".saving")
}

// Puts the finished .saving file in the real one's place. The page could only have written the .saving file where it may write, and
// this only ever moves one onto a file beside it, or onto the file a link beside it stands for, if that's InText's to write.
#[tauri::command]
async fn finish_save(app: tauri::AppHandle, path: String, tmp: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        use tauri_plugin_fs::FsExt;
        let may = |p: &std::path::Path| app.try_fs_scope().is_some_and(|s| s.is_allowed(p)) || ours(&app, &p.to_string_lossy()).is_some();
        swap_in(std::path::Path::new(&path), std::path::Path::new(&tmp), may).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}
fn swap_in(path: &std::path::Path, tmp: &std::path::Path, may: impl Fn(&std::path::Path) -> bool) -> std::io::Result<()> {
    use std::io::{Error, ErrorKind};
    if !is_saving(path, tmp) || !std::fs::symlink_metadata(tmp)?.is_file() {
        return Err(Error::new(ErrorKind::InvalidInput, "That isn't a save to finish."));
    }
    settle(tmp)?;
    let linked = std::fs::symlink_metadata(path).is_ok_and(|m| m.file_type().is_symlink());
    // (a link to nothing is replaced, like any file that's gone)
    let Some(real) = linked.then(|| std::fs::canonicalize(path).ok()).flatten() else { return replace(path, tmp) };
    // A link: the file it stands for is saved, and the link stays. That file may be on another drive, which nothing can be moved to
    // in one step, so the text is copied beside it first, under a name nothing there has.
    if !real.is_file() || !may(&real) {
        return Err(Error::new(ErrorKind::PermissionDenied, format!("This is a link to a file InText can't write to: {}", real.display())));
    }
    let name = real.file_name().unwrap_or_default().to_string_lossy().chars().take(40).collect::<String>();
    let near = (0..100)
        .map(|n| real.with_file_name(format!(".{name}.{n}.saving")))
        .find(|p| std::fs::symlink_metadata(p).is_err())
        .ok_or_else(|| Error::new(ErrorKind::AlreadyExists, "Too many unfinished saves beside that file."))?;
    let done = (|| {
        let mut out = std::fs::File::options().write(true).create_new(true).open(&near)?;
        std::io::copy(&mut std::fs::File::open(tmp)?, &mut out)?;
        drop(out);
        settle(&near)?;
        replace(&real, &near)
    })();
    // InText's own temporary files, never the writer's: the copy that wasn't used, or the one that was copied from
    let _ = std::fs::remove_file(if done.is_ok() { tmp } else { near.as_path() });
    done
}
// Waits until what was written is on the disk itself, not only in the system's memory. Otherwise a power cut just after the swap
// could leave the new name on an empty file. Some drives (network folders, a few memory cards) can't promise that and say so:
// only a real failure to write stops the save.
fn settle(p: &std::path::Path) -> std::io::Result<()> {
    match std::fs::File::options().write(true).open(p)?.sync_all() {
        Err(e) if lost(&e) => Err(e),
        _ => Ok(()),
    }
}
fn lost(e: &std::io::Error) -> bool {
    #[cfg(unix)]
    let codes = [libc::EIO, libc::ENOSPC, libc::EDQUOT];
    #[cfg(not(unix))]
    let codes = [112, 39, 1117, 1295]; // disk full (two ways), device error, over a quota
    e.raw_os_error().is_some_and(|c| codes.contains(&c))
}
// Moves a finished file onto the one it replaces, in one step, keeping what the old one had besides its text
fn replace(path: &std::path::Path, tmp: &std::path::Path) -> std::io::Result<()> {
    if path.is_file() {
        // (Windows does both in one call, with the file's permissions, tags and creation date. Where that isn't to be had, such as
        // a network folder, the plain swap below does)
        #[cfg(windows)]
        {
            use windows::{core::HSTRING, core::PCWSTR, Win32::Storage::FileSystem as w};
            let flags = w::REPLACEFILE_IGNORE_MERGE_ERRORS | w::REPLACEFILE_IGNORE_ACL_ERRORS;
            if unsafe { w::ReplaceFileW(&HSTRING::from(path.as_os_str()), &HSTRING::from(tmp.as_os_str()), PCWSTR::null(), flags, None, None) }.is_ok() {
                return Ok(());
            }
        }
        #[cfg(unix)]
        dress(path, tmp);
    }
    std::fs::rename(tmp, path).inspect_err(|_| {
        // (it stays for the next try, which has to be able to write it)
        #[cfg(unix)]
        let _ = std::fs::set_permissions(tmp, std::os::unix::fs::PermissionsExt::from_mode(0o600));
    })?;
    // the folder's own record of the swap. If that can't be waited for, a power cut brings back the previous save, whole.
    #[cfg(unix)]
    if let Some(d) = path.parent().and_then(|d| std::fs::File::open(d).ok()) {
        let _ = d.sync_all();
    }
    Ok(())
}
// Gives the new file what the old one had: its group, who may read and write it, its tags, and on a Mac when it was made. What a
// drive doesn't have (a memory card, a phone's shared storage) is left out; none of it is worth failing a save for.
#[cfg(unix)]
fn dress(from: &std::path::Path, to: &std::path::Path) {
    use std::os::unix::fs::{MetadataExt, PermissionsExt};
    let (Ok(was), Ok(now)) = (std::fs::metadata(from), std::fs::metadata(to)) else { return };
    let mut mode = was.mode() & 0o777;
    if was.gid() != now.gid() && std::os::unix::fs::chown(to, None, Some(was.gid())).is_err() {
        mode = (mode & 0o707) | ((mode & 0o007) << 3); // (a different group now: it gets no more than everyone else)
    }
    tags(from, to);
    #[cfg(target_os = "macos")]
    if let (Ok(made), Ok(f)) = (was.created(), std::fs::File::options().write(true).open(to)) {
        use std::os::macos::fs::FileTimesExt;
        let _ = f.set_times(std::fs::FileTimes::new().set_created(made));
    }
    let _ = std::fs::set_permissions(to, std::fs::Permissions::from_mode(mode));
}
// Finder tags, comments and access lists
#[cfg(target_os = "macos")]
fn tags(from: &std::path::Path, to: &std::path::Path) {
    use std::os::unix::ffi::OsStrExt;
    let c = |p: &std::path::Path| std::ffi::CString::new(p.as_os_str().as_bytes()).ok();
    if let (Some(a), Some(b)) = (c(from), c(to)) {
        unsafe { libc::copyfile(a.as_ptr(), b.as_ptr(), std::ptr::null_mut(), libc::COPYFILE_ACL | libc::COPYFILE_XATTR) };
    }
}
// Linux: what file managers keep (tags, ratings, comments) and access lists
#[cfg(target_os = "linux")]
fn tags(from: &std::path::Path, to: &std::path::Path) {
    use std::os::unix::ffi::OsStrExt;
    let c = |p: &std::path::Path| std::ffi::CString::new(p.as_os_str().as_bytes()).ok();
    let (Some(a), Some(b)) = (c(from), c(to)) else { return };
    let mut names = vec![0u8; 65536];
    let n = unsafe { libc::listxattr(a.as_ptr(), names.as_mut_ptr().cast(), names.len()) };
    for name in names[..n.max(0) as usize].split(|x| *x == 0).filter(|x| x.starts_with(b"user.") || *x == b"system.posix_acl_access") {
        let (Ok(k), mut v) = (std::ffi::CString::new(name), vec![0u8; 65536]) else { continue };
        let n = unsafe { libc::getxattr(a.as_ptr(), k.as_ptr(), v.as_mut_ptr().cast(), v.len()) };
        if n >= 0 {
            unsafe { libc::setxattr(b.as_ptr(), k.as_ptr(), v.as_ptr().cast(), n as usize, 0) };
        }
    }
}
#[cfg(all(unix, not(any(target_os = "macos", target_os = "linux"))))]
fn tags(_from: &std::path::Path, _to: &std::path::Path) {}

// How much room is left on the drive a folder is on, and how big the drive is, in bytes: (free, total). Only for the warning that
// space is running low (src/space.js) and before big copies; saving never depends on it. None when the system can't say.
#[tauri::command]
async fn free_space(path: String) -> Option<(u64, u64)> {
    disk_room(std::path::Path::new(&path)).filter(|r| r.1 > 0)
}
#[cfg(unix)]
#[allow(clippy::unnecessary_cast)] // (the fields are 32 bits wide on macOS)
fn disk_room(p: &std::path::Path) -> Option<(u64, u64)> {
    use std::os::unix::ffi::OsStrExt;
    let c = std::ffi::CString::new(p.as_os_str().as_bytes()).ok()?;
    let mut s: libc::statvfs = unsafe { std::mem::zeroed() };
    if unsafe { libc::statvfs(c.as_ptr(), &mut s) } != 0 {
        return None;
    }
    let unit = s.f_frsize as u64;
    Some(((s.f_bavail as u64).saturating_mul(unit), (s.f_blocks as u64).saturating_mul(unit)))
}
#[cfg(windows)]
fn disk_room(p: &std::path::Path) -> Option<(u64, u64)> {
    use windows::{core::HSTRING, Win32::Storage::FileSystem::GetDiskFreeSpaceExW};
    let (mut free, mut total) = (0u64, 0u64);
    // the first is what this user may use, which a quota can make less than what's free
    unsafe { GetDiskFreeSpaceExW(&HSTRING::from(p.as_os_str()), Some(&mut free), Some(&mut total), None) }.ok()?;
    Some((free, total))
}

// ---- Finding binders on this computer ----
// Called at every launch (in the background, after the splash is showing). Walks the user's home folder, plus iCloud Drive on
// macOS, and returns every folder that holds a .binder folder (or the .intext folder of an earlier version). Each one found is
// also opened to the app's file access, which the persisted-scope plugin remembers, so the binder can be listed and opened
// without picking it again.
//
// The walk is kept cheap and polite: it skips hidden folders, symbolic links (no loops, no leaving the home folder), system and
// application data (Library, AppData), and big generated folders (node_modules, .git, build output); it doesn't look inside a
// binder it has found; and it stops after 12 folder levels, 250,000 folders or 20 seconds, whichever comes first.
#[tauri::command]
async fn find_binders(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    use tauri::Manager;
    // On a phone there is no home folder in the desktop sense; the app's Documents folder is where its Binders are
    let home = app.path().home_dir().or_else(|_| app.path().document_dir()).map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        use std::time::{Duration, Instant};
        const SKIP: &[&str] = &[
            "node_modules", "Library", "AppData", "Application Data", "$Recycle.Bin", "System Volume Information",
            "target", "dist", "build", "__pycache__", "venv", "Pictures", "Music", "Movies", "Videos", "snap",
            // Android's shared storage: other apps' data, and the camera roll
            "Android", "DCIM",
        ];
        let mut roots = vec![home.clone()];
        // Android: Binders live in the phone's shared storage (readable once All files access is on), not in the app's own folder
        #[cfg(target_os = "android")]
        {
            let shared = std::path::PathBuf::from("/storage/emulated/0");
            if shared.is_dir() {
                roots.push(shared);
            }
        }
        let icloud = home.join("Library/Mobile Documents/com~apple~CloudDocs");
        if icloud.is_dir() {
            roots.push(icloud);
        }
        let start = Instant::now();
        let (mut found, mut visited) = (Vec::new(), 0usize);
        let mut bibles: Vec<String> = Vec::new();
        let mut stack: Vec<(std::path::PathBuf, usize)> = roots.into_iter().map(|r| (r, 0)).collect();
        while let Some((dir, depth)) = stack.pop() {
            visited += 1;
            if visited > 250_000 || start.elapsed() > Duration::from_secs(20) {
                break;
            }
            let entries = match std::fs::read_dir(&dir) {
                Ok(e) => e,
                Err(_) => continue, // no permission, gone, not a folder: skip quietly
            };
            let mut subdirs = Vec::new();
            let mut is_binder = false;
            let mut is_bible = false;
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                let ft = match entry.file_type() {
                    Ok(t) => t,
                    Err(_) => continue,
                };
                if !ft.is_dir() || ft.is_symlink() {
                    continue;
                }
                if name == ".binder" || name == ".intext" {
                    is_binder = true;
                } else if name == ".bible" {
                    is_bible = true; // a Bible: a folder of Binders (looked into like any folder, below)
                } else if !name.starts_with('.') && !SKIP.contains(&name.as_str()) && depth < 12 {
                    subdirs.push(entry.path());
                }
            }
            if is_binder {
                found.push(dir.to_string_lossy().to_string());
                continue; // binders don't hold other binders
            }
            if is_bible {
                bibles.push(dir.to_string_lossy().to_string());
            }
            stack.extend(subdirs.into_iter().map(|d| (d, depth + 1)));
        }
        (found, bibles)
    })
    .await
    .map_err(|e| e.to_string())
    .map(|(found, bibles)| {
        use tauri_plugin_fs::FsExt;
        let scope = app.fs_scope();
        for b in &found {
            let _ = scope.allow_directory(b, true);
        }
        // A Bible is opened to file access as a whole (its .bible folder, its Bible Notes, and every Binder in it): the page
        // reads its settings and checks whether a Binder sits in one. Only the Bibles themselves are returned as Binders aren't:
        // the page finds them by their Binders (a Binder whose folder above has .bible).
        for b in &bibles {
            let _ = scope.allow_directory(b, true);
        }
        found
    })
}

// ---- Bibles: a folder of Binders (src/bible.js) ----
// The page may only reach the Binders it opened or found, never the folder they sit in, so the two steps that touch that folder
// happen here, each checked whatever the page asks:
// make_bible: a new, empty Bible folder beside a Binder you have (its name new there, a plain folder name), with its .bible
// folder; it's opened to file access, so the page can then move Binders into it and write its settings.
#[tauri::command]
fn make_bible(app: tauri::AppHandle, first: String, name: String) -> Result<String, String> {
    use tauri_plugin_fs::FsExt;
    let refused = || "InText can only make a Bible beside a Binder it has opened.".to_string();
    let b = std::fs::canonicalize(&first).map_err(|_| refused())?;
    let allowed = app.try_fs_scope().is_some_and(|s| s.is_allowed(&b));
    if !b.join(".binder").is_dir() || !allowed {
        return Err(refused());
    }
    let clean = plain_name(&name).ok_or_else(|| "That name can't be a folder name.".to_string())?;
    let clean = clean.as_str();
    let parent = b.parent().ok_or_else(refused)?;
    let dir = parent.join(clean);
    if dir.exists() {
        return Err(format!("“{clean}” already exists there."));
    }
    std::fs::create_dir(&dir).map_err(|e| format!("Couldn't make the Bible's folder: {e}"))?;
    std::fs::create_dir(dir.join(".bible")).map_err(|e| format!("Couldn't make the Bible's folder: {e}"))?;
    if let Some(s) = app.try_fs_scope() {
        let _ = s.allow_directory(&dir, true);
    }
    Ok(dir.to_string_lossy().to_string())
}

// A name InText will give a folder or file: trimmed, not empty, not hidden (a leading dot), and none of the characters a folder name
// can't hold on some system (/ \ : * ? " < > |) or control characters. None: refused.
fn plain_name(name: &str) -> Option<String> {
    let clean = name.trim();
    let bad = clean.is_empty() || clean.starts_with('.') || clean.chars().any(|c| matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') || c.is_control());
    (!bad).then(|| clean.to_string())
}

// ---- On Your Shelf: Rename, Duplicate, Move to Trash, Show in Finder (the start page's right-click menu, main.js) ----
// What a Shelf entry is: a Binder (a folder holding .binder), a Bible (a folder holding .bible), or a loose screenplay or note (a
// file with InText's extensions). Every command below takes only one of those, and only one InText has opened or found (in its
// file scope, kept between sessions by the persisted-scope plugin), whatever the page asks. The Shelf's folder above isn't
// open to the page, so these steps happen here.
#[derive(PartialEq)]
enum ShelfKind {
    Binder,
    Bible,
    Script,
}
fn shelf_kind(p: &std::path::Path) -> Option<ShelfKind> {
    if p.is_dir() && p.join(".bible").is_dir() {
        Some(ShelfKind::Bible)
    } else if p.is_dir() && p.join(".binder").is_dir() {
        Some(ShelfKind::Binder)
    } else if p.is_file() && p.extension().and_then(|e| e.to_str()).is_some_and(|e| matches!(e.to_ascii_lowercase().as_str(), "fountain" | "md" | "markdown" | "txt")) {
        Some(ShelfKind::Script)
    } else {
        None
    }
}
fn shelf_item(app: &tauri::AppHandle, path: &str) -> Result<(std::path::PathBuf, ShelfKind), String> {
    use tauri_plugin_fs::FsExt;
    let refused = || "InText only changes a Binder, Bible or screenplay that's on its Shelf.".to_string();
    let p = std::fs::canonicalize(path).map_err(|_| refused())?;
    let kind = shelf_kind(&p).ok_or_else(refused)?;
    // The file scope holds what was opened from a dialog or found. A loose screenplay InText made is in Documents/InText, which the
    // page may use by its capabilities instead, so the scope doesn't know it: that's InText's own file, as it is for the Trash.
    let allowed = app.try_fs_scope().is_some_and(|s| s.is_allowed(&p)) || (kind == ShelfKind::Script && ours(app, path).is_some());
    if !allowed {
        return Err(refused());
    }
    Ok((p, kind))
}
// For the Shelf's menu: is it still there, and may it be renamed, copied or sent to the Trash (the rest is grayed out)
#[tauri::command]
fn shelf_can(app: tauri::AppHandle, path: String) -> (bool, bool) {
    let there = std::fs::canonicalize(&path).ok().and_then(|p| shelf_kind(&p)).is_some();
    (there, shelf_item(&app, &path).is_ok())
}
// What the page may reach from now on: a folder with everything in it, or one file
fn allow_new(app: &tauri::AppHandle, p: &std::path::Path) {
    use tauri_plugin_fs::FsExt;
    if let Some(s) = app.try_fs_scope() {
        let _ = if p.is_dir() { s.allow_directory(p, true) } else { s.allow_file(p) };
    }
}

// Rename: in the same folder, to a plain name (a screenplay or note keeps its extension), never over anything already there
// (a change of capitals only, "draft" to "Draft", is allowed: on Mac and Windows disks that's the same name). Answers the new path.
#[tauri::command]
fn rename_shelf_item(app: tauri::AppHandle, path: String, name: String) -> Result<String, String> {
    let (p, kind) = shelf_item(&app, &path)?;
    let mut clean = plain_name(&name).ok_or_else(|| "That name can't be a folder or file name.".to_string())?;
    if kind == ShelfKind::Script {
        let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("fountain").to_string();
        if !clean.to_lowercase().ends_with(&format!(".{}", ext.to_lowercase())) {
            clean = format!("{clean}.{ext}");
        }
    }
    let parent = p.parent().ok_or_else(|| "It can't be renamed there.".to_string())?;
    let dest = parent.join(&clean);
    if dest.exists() && std::fs::canonicalize(&dest).ok().as_ref() != Some(&p) {
        return Err(format!("“{clean}” already exists there."));
    }
    std::fs::rename(&p, &dest).map_err(|e| format!("Couldn't rename it: {e}"))?;
    allow_new(&app, &dest);
    Ok(as_given(&path, &dest))
}
// The new path spelled the way the page gave the old one: canonicalize resolves links and, on Windows, adds \\?\ in front, and the
// Shelf remembers everything by the path it was given, so the answer is that path's folder with the new name
fn as_given(given: &str, dest: &std::path::Path) -> String {
    let g = std::path::Path::new(given.trim_end_matches(['/', '\\']));
    match dest.file_name() {
        Some(n) => g.with_file_name(n).to_string_lossy().to_string(),
        None => dest.to_string_lossy().to_string(),
    }
}

// Duplicate: a copy beside it, "<name> copy" (or "copy 2"...), with everything in it (a Binder's .binder, a Bible's Binders),
// never over anything already there: the copy's folder is made new, and a file copy is created new. Symlinks aren't followed.
// Answers the new path.
#[tauri::command]
async fn duplicate_shelf_item(app: tauri::AppHandle, path: String) -> Result<String, String> {
    let (p, kind) = shelf_item(&app, &path)?;
    let parent = p.parent().ok_or_else(|| "It can't be copied there.".to_string())?.to_path_buf();
    let (stem, ext) = if kind == ShelfKind::Script {
        (p.file_stem().map(|n| n.to_string_lossy().to_string()).unwrap_or_default(), p.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default())
    } else {
        (p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default(), String::new())
    };
    let mut dest = parent.join(format!("{stem} copy{ext}"));
    let mut k = 1;
    while dest.exists() {
        k += 1;
        dest = parent.join(format!("{stem} copy {k}{ext}"));
    }
    let (from, to) = (p.clone(), dest.clone());
    tauri::async_runtime::spawn_blocking(move || copy_new(&from, &to))
        .await
        .map_err(|e| format!("Couldn't copy it: {e}"))?
        .map_err(|e| format!("The copy stopped partway ({e}); what was copied is in “{}”.", dest.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default()))?;
    allow_new(&app, &dest);
    Ok(as_given(&path, &dest))
}
fn copy_new(a: &std::path::Path, b: &std::path::Path) -> std::io::Result<()> {
    if a.is_file() {
        let mut out = std::fs::OpenOptions::new().write(true).create_new(true).open(b)?;
        std::io::copy(&mut std::fs::File::open(a)?, &mut out)?;
        return Ok(());
    }
    std::fs::create_dir(b)?;
    for e in std::fs::read_dir(a)? {
        let e = e?;
        let ft = e.file_type()?;
        if ft.is_symlink() {
            continue;
        }
        copy_new(&e.path(), &b.join(e.file_name()))?;
    }
    Ok(())
}

// Move to Trash: a Binder (with everything in it) or a loose screenplay or note to the Trash / Recycle Bin, never deleted; the
// page asks first. A Bible goes by Delete Bible (trash_bible), which asks what becomes of its Binders.
#[cfg(desktop)]
#[tauri::command]
async fn trash_shelf_item(app: tauri::AppHandle, path: String) -> Result<(), String> {
    let (p, kind) = shelf_item(&app, &path)?;
    if kind == ShelfKind::Bible {
        return Err("A Bible goes to the Trash by Delete Bible. Nothing was deleted.".into());
    }
    to_system_trash(p).await
}
#[cfg(not(desktop))]
#[tauri::command]
async fn trash_shelf_item(_path: String) -> Result<(), String> {
    Err("On a phone, delete a Binder in a file manager app. Nothing was deleted.".into())
}

// Show in Finder / File Explorer / the file manager: its folder opened with it selected. Desktop only (a phone has no file
// browser to send it to); the menu doesn't offer it elsewhere.
#[cfg(desktop)]
#[tauri::command]
fn show_in_folder(path: String) -> Result<(), String> {
    // Only looked at, never changed, so it doesn't have to be one InText may change: a Binder, Bible, screenplay or note that's there
    let p = std::fs::canonicalize(&path).ok().filter(|p| shelf_kind(p).is_some()).ok_or_else(|| "It isn't there any more: it was moved, renamed or deleted.".to_string())?;
    let failed = |e: std::io::Error| format!("Couldn't open its folder: {e}");
    #[cfg(target_os = "macos")]
    std::process::Command::new("open").arg("-R").arg(&p).spawn().map_err(failed)?;
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        // canonicalize gives \\?\C:\... (or \\?\UNC\server\...), which File Explorer doesn't take: back to the plain form
        let raw = p.to_string_lossy().to_string();
        let s = if let Some(r) = raw.strip_prefix(r"\\?\UNC\") {
            format!(r"\\{r}")
        } else if let Some(r) = raw.strip_prefix(r"\\?\") {
            r.to_string()
        } else {
            raw.clone()
        };
        // (raw: File Explorer wants /select,"path" exactly, which Rust's own quoting would wrap again)
        std::process::Command::new("explorer").raw_arg(format!("/select,\"{s}\"")).spawn().map_err(failed)?;
    }
    #[cfg(target_os = "linux")]
    {
        // The freedesktop file manager interface selects it (Files, Dolphin, Nemo, Caja...); without one, its folder is opened
        let mut uri = String::from("file://");
        for b in p.to_string_lossy().bytes() {
            if b.is_ascii_alphanumeric() || matches!(b, b'/' | b'-' | b'_' | b'.' | b'~') {
                uri.push(b as char);
            } else {
                uri.push_str(&format!("%{b:02X}"));       // (a comma too: dbus-send would split the list there)
            }
        }
        let shown = std::process::Command::new("dbus-send")
            .args(["--session", "--print-reply", "--dest=org.freedesktop.FileManager1", "/org/freedesktop/FileManager1", "org.freedesktop.FileManager1.ShowItems"])
            .arg(format!("array:string:{uri}"))
            .arg("string:")
            .output()
            .is_ok_and(|o| o.status.success());
        if !shown {
            let dir = p.parent().unwrap_or(&p);
            std::process::Command::new("xdg-open").arg(dir).spawn().map_err(failed)?;
        }
    }
    Ok(())
}
#[cfg(not(desktop))]
#[tauri::command]
fn show_in_folder(_path: String) -> Result<(), String> {
    Err("A phone has no file browser to show it in.".into())
}

// After a Binder on another drive was copied into a Bible (a move across drives has to copy), the original goes to the Trash /
// Recycle Bin, never deleted. All must hold: the original is a Binder you have (opened or found); the copy is a Binder inside
// a Bible, and not the same folder; and every file of the original is in the copy, the same size. Anything else is refused,
// and the original stays where it is.
#[cfg(desktop)]
#[tauri::command]
async fn trash_moved_binder(app: tauri::AppHandle, path: String, copy: String) -> Result<(), String> {
    use tauri_plugin_fs::FsExt;
    let refused = |why: &str| format!("The original Binder was kept: {why}.");
    let p = std::fs::canonicalize(&path).map_err(|_| refused("it can't be found"))?;
    let c = std::fs::canonicalize(&copy).map_err(|_| refused("its copy can't be found"))?;
    let allowed = app.try_fs_scope().is_some_and(|s| s.is_allowed(&p));
    let in_bible = c.parent().is_some_and(|b| b.join(".bible").is_dir());
    if !p.join(".binder").is_dir() || !allowed || !c.join(".binder").is_dir() || !in_bible || c == p || c.starts_with(&p) {
        return Err(refused("InText couldn't confirm the copy"));
    }
    let (pp, cc) = (p.clone(), c.clone());
    let same = tauri::async_runtime::spawn_blocking(move || same_files(&pp, &cc)).await.map_err(|e| e.to_string())?;
    if !same {
        return Err(refused("its copy isn't complete"));
    }
    to_system_trash(p).await
}
#[cfg(not(desktop))]
#[tauri::command]
async fn trash_moved_binder(_path: String, _copy: String) -> Result<(), String> {
    Err("The original Binder was kept: phones keep their Binders on one drive.".into())
}
// Take Out of Bible: a Binder in a Bible moves back out, beside the Bible (renamed "Name 2" there if its name is taken). It must
// be a Binder you have, right inside a Bible; it stays on the same drive, so it's a rename.
#[tauri::command]
fn leave_bible(app: tauri::AppHandle, binder: String) -> Result<String, String> {
    use tauri_plugin_fs::FsExt;
    let refused = || "InText can only take out a Binder that's in a Bible.".to_string();
    let b = std::fs::canonicalize(&binder).map_err(|_| refused())?;
    let allowed = app.try_fs_scope().is_some_and(|s| s.is_allowed(&b));
    let bible = b.parent().ok_or_else(refused)?;
    if !b.join(".binder").is_dir() || !bible.join(".bible").is_dir() || !allowed {
        return Err(refused());
    }
    let out = bible.parent().ok_or_else(refused)?;
    let name = b.file_name().map(|n| n.to_string_lossy().to_string()).ok_or_else(refused)?;
    let mut dest = out.join(&name);
    let mut k = 1;
    while dest.exists() {
        k += 1;
        dest = out.join(format!("{name} {k}"));
    }
    std::fs::rename(&b, &dest).map_err(|e| format!("Couldn't move it out of the Bible: {e}"))?;
    if let Some(s) = app.try_fs_scope() {
        let _ = s.allow_directory(&dest, true);
    }
    Ok(dest.to_string_lossy().to_string())
}

// Delete Bible: the Bible's folder to the Trash / Recycle Bin (never deleted), with whatever is still in it: only its .bible and
// Bible Notes once its Binders were taken out, or every Binder in it when the writer chose that (the page asks first, naming
// them). It must be a Bible you have.
#[cfg(desktop)]
#[tauri::command]
async fn trash_bible(app: tauri::AppHandle, path: String) -> Result<(), String> {
    use tauri_plugin_fs::FsExt;
    let refused = || "InText only moves a Bible it has opened to the Trash.".to_string();
    let p = std::fs::canonicalize(&path).map_err(|_| refused())?;
    let allowed = app.try_fs_scope().is_some_and(|s| s.is_allowed(&p));
    if !p.join(".bible").is_dir() || !allowed {
        return Err(refused());
    }
    to_system_trash(p).await
}
#[cfg(not(desktop))]
#[tauri::command]
async fn trash_bible(_path: String) -> Result<(), String> {
    Err("On a phone, delete a Bible in a file manager app. Nothing was deleted.".into())
}

// Every file under a is in b at the same place, byte for byte (b may have more). Sizes are compared first, so most differences
// cost nothing; then the contents, so a copy damaged on the way but the same size isn't taken for a good one, and the original
// isn't sent to the Trash on its word. Symlinks aren't followed.
#[cfg(desktop)]
fn same_files(a: &std::path::Path, b: &std::path::Path) -> bool {
    let mut stack = vec![std::path::PathBuf::new()];
    while let Some(rel) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(a.join(&rel)) else { return false };
        for e in entries.flatten() {
            let Ok(ft) = e.file_type() else { return false };
            let r = rel.join(e.file_name());
            if ft.is_symlink() {
                continue;
            } else if ft.is_dir() {
                stack.push(r);
            } else {
                let (Ok(ma), Ok(mb)) = (e.metadata(), std::fs::metadata(b.join(&r))) else { return false };
                if !mb.is_file() || ma.len() != mb.len() || !same_bytes(&a.join(&r), &b.join(&r)) {
                    return false;
                }
            }
        }
    }
    true
}

// Two files with the same contents: read side by side in 64 KB pieces, so a large file never has to fit in memory at once
#[cfg(desktop)]
fn same_bytes(a: &std::path::Path, b: &std::path::Path) -> bool {
    let (Ok(mut fa), Ok(mut fb)) = (std::fs::File::open(a), std::fs::File::open(b)) else { return false };
    let (mut ba, mut bb) = (vec![0u8; 65536], vec![0u8; 65536]);
    loop {
        let Ok(na) = read_full(&mut fa, &mut ba) else { return false };
        let Ok(nb) = read_full(&mut fb, &mut bb) else { return false };
        if na != nb || ba[..na] != bb[..nb] {
            return false;
        }
        if na == 0 {
            return true;
        }
    }
}
// Fills buf as far as the file goes (a read may return less than asked before the end), answering how much was read
#[cfg(desktop)]
fn read_full(f: &mut std::fs::File, buf: &mut [u8]) -> std::io::Result<usize> {
    use std::io::Read;
    let mut n = 0;
    while n < buf.len() {
        match f.read(&mut buf[n..])? {
            0 => break,
            k => n += k,
        }
    }
    Ok(n)
}

// After an update on macOS, make Finder and the Dock show the new icon. The updater swaps the whole InText.app, icon included,
// but macOS caches app icons: touching the bundle tells Finder it changed, and re-registering it with Launch Services refreshes
// the cached icon (Dock, Launchpad, Spotlight). Runs once per new version, in the background, and any failure is harmless:
// the worst case is the old icon until macOS refreshes it on its own.
#[cfg(target_os = "macos")]
fn refresh_icon_after_update(app: &tauri::App) {
    use tauri::Manager;
    let version = app.package_info().version.to_string();
    let Ok(dir) = app.path().app_config_dir() else { return };
    let mark = dir.join(".icon-version");
    if std::fs::read_to_string(&mark).map(|v| v.trim() == version).unwrap_or(false) {
        return;
    }
    let _ = std::fs::create_dir_all(&dir);
    let _ = std::fs::write(&mark, &version);
    // .../InText.app/Contents/MacOS/InText -> .../InText.app
    let Some(bundle) = std::env::current_exe().ok().and_then(|e| e.ancestors().nth(3).map(|p| p.to_path_buf())) else { return };
    if bundle.extension().map(|x| x != "app").unwrap_or(true) {
        return; // not running from an app bundle (a development build)
    }
    std::thread::spawn(move || {
        let _ = std::process::Command::new("/usr/bin/touch").arg(&bundle).status();
        let _ = std::process::Command::new(
            "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister",
        )
        .arg("-f")
        .arg(&bundle)
        .status();
    });
}

// Install a chosen version (Check for updates… lists every published release; the newest is the default). The updater normally
// only reads the newest release's feed and only moves forward; here it reads the chosen release's own latest.json and accepts
// any version other than the one running, so older versions can be chosen too. Every update is still checked against InText's
// signing key (tauri.conf.json), so only InText's own signed builds can be installed. The address is built here from the
// version number alone, which must look like 1.2.3, so the page can't point the updater anywhere else.
#[tauri::command]
async fn install_version(app: tauri::AppHandle, version: String) -> Result<(), String> {
    if !is_version(&version) {
        return Err("that isn't a version number".into());
    }
    #[cfg(desktop)]
    {
        use tauri_plugin_updater::UpdaterExt;
        let updater = app
            .updater_builder()
            .endpoints(vec![feed_of(&version)?])
            .map_err(|e| e.to_string())?
            .version_comparator(|current, release| release.version != current)
            .build()
            .map_err(|e| e.to_string())?;
        match updater.check().await.map_err(|e| e.to_string())? {
            Some(update) => update.download_and_install(|_, _| {}, || {}).await.map_err(|e| e.to_string()),
            None => Err("that's the version you have".into()),
        }
    }
    #[cfg(mobile)]
    {
        let _ = app;
        Err("on phones and tablets, updates come with the app".into())
    }
}

fn is_version(v: &str) -> bool {
    v.split('.').count() == 3 && v.split('.').all(|p| !p.is_empty() && p.len() <= 4 && p.chars().all(|c| c.is_ascii_digit()))
}
// The update feed of one release. InText's own repository is part of the address, so a version is all the page can choose.
#[cfg(desktop)]
fn feed_of(version: &str) -> Result<tauri::Url, String> {
    format!("https://github.com/TheMoorePaul/intext-screentyper/releases/download/v{version}/latest.json").parse().map_err(|e| format!("{e}"))
}

// An early version (Settings > Updates > Early Versions): looks at that release's own feed, since GitHub's "latest" never is a
// pre-release, and answers what the updater plugin's own check answers, so the page downloads and installs it the same way, with
// the same signature check. Only a newer version than this one is an update; going back is install_version's.
#[tauri::command]
async fn find_version(webview: tauri::Webview, version: String) -> Result<Option<serde_json::Value>, String> {
    if !is_version(&version) {
        return Err("that isn't a version number".into());
    }
    #[cfg(desktop)]
    {
        use tauri::Manager;
        use tauri_plugin_updater::UpdaterExt;
        let updater = webview.updater_builder().endpoints(vec![feed_of(&version)?]).map_err(|e| e.to_string())?.build().map_err(|e| e.to_string())?;
        let Some(up) = updater.check().await.map_err(|e| e.to_string())? else { return Ok(None) };
        let (current, found, body, raw) = (up.current_version.clone(), up.version.clone(), up.body.clone(), up.raw_json.clone());
        let rid = webview.resources_table().add(up);
        Ok(Some(serde_json::json!({ "rid": rid, "currentVersion": current, "version": found, "body": body, "rawJson": raw })))
    }
    #[cfg(mobile)]
    {
        let _ = webview;
        Ok(None) // (phones get their updates as a new APK: main.js checkAndroid)
    }
}

// Percent-encoding for a link's query (Report a Problem's address, and the mailto: fallback for emailing a PDF on Windows), by hand,
// so no extra library is needed: letters, digits and - _ . ~ stay as they are, every other byte becomes %XX.
fn pct(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            _ => format!("%{:02X}", b),
        })
        .collect()
}

// Report a problem: opens a new GitHub issue for InText in the default web browser, with the title and text filled in. The address
// is built here, from a fixed start, so the page can only ever open InText's own "new issue" form, never another address.
#[tauri::command]
fn report_problem(title: String, body: String) -> Result<(), String> {
    // GitHub refuses very long addresses; the text is a short form plus a few lines of details, far below this
    let body: String = body.chars().take(6000).collect();
    let url = format!(
        "https://github.com/TheMoorePaul/intext-screentyper/issues/new?title={}&body={}",
        pct(&title.chars().take(200).collect::<String>()),
        pct(&body)
    );
    open_in_browser(&url)
}

// Help › The full guide: docs/GUIDE.md on GitHub, in the web browser. The address is fixed here, so the page can't ask the
// app to open anything else.
#[tauri::command]
fn open_guide() -> Result<(), String> {
    open_in_browser("https://github.com/TheMoorePaul/intext-screentyper/blob/main/docs/GUIDE.md")
}

// A desktop update that couldn't be installed: InText's releases on GitHub, to download the installer by hand (main.js
// updateFailed). Fixed here like the guide, so the page can't ask the app to open anything else.
#[tauri::command]
fn open_releases() -> Result<(), String> {
    open_in_browser("https://github.com/TheMoorePaul/intext-screentyper/releases")
}

// Opens an address in the system's web browser (desktop only; the phone apps have no browser to hand it to from here)
fn open_in_browser(url: &str) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    let r = std::process::Command::new("open").arg(url).spawn();
    // rundll32's URL handler, rather than "cmd /c start", so the & in the address isn't read as a command separator
    #[cfg(target_os = "windows")]
    let r = std::process::Command::new("rundll32").args(["url.dll,FileProtocolHandler", url]).spawn();
    #[cfg(target_os = "linux")]
    let r = std::process::Command::new("xdg-open").arg(url).spawn();
    #[cfg(mobile)]
    let r: std::io::Result<()> = { let _ = url; Err(std::io::Error::new(std::io::ErrorKind::Unsupported, "not on phones")) };
    r.map(|_| ()).map_err(|e| format!("Couldn't open the web browser: {e}"))
}

// The app: its plugins (the desktop-only ones only on desktops), the commands the page may call, and the window
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        // must come after the fs plugin: it saves and restores the fs access scope
        .plugin(tauri_plugin_persisted_scope::init());
    // The window opens where it was last closed: same screen, position and size, maximized or full screen (desktop only).
    // This plugin has to be in place BEFORE the window exists: it puts the window back, and starts keeping track of it, at the
    // moment the window is created. Tauri creates the window just before running .setup below, so registered in there (as it once
    // was) it never saw the window at all, and the window's place was never saved, after an update or otherwise.
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_window_state::Builder::default().build());
    builder
        // Updates (desktop only): the updater checks the release feed and installs a signed update; process restarts the app after
        .setup(|_app| {
            #[cfg(desktop)]
            {
                _app.handle().plugin(tauri_plugin_updater::Builder::new().build())?;
                _app.handle().plugin(tauri_plugin_process::init())?;
            }
            #[cfg(target_os = "macos")]
            refresh_icon_after_update(_app);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![set_dock_icon, allow_saving, finish_save, free_space, find_binders, make_bible, rename_shelf_item, duplicate_shelf_item, trash_shelf_item, shelf_can, show_in_folder, trash_moved_binder, leave_bible, trash_bible, email_file, move_to_trash, trash_moved_loose, binder_trash, empty_binder_trash, report_problem, open_guide, open_releases, install_version, find_version])
        .run(tauri::generate_context!())
        .expect("error while running InText");
}

// same_files decides whether the original of a Binder moved across drives may go to the Trash, so it's checked on real folders
#[cfg(all(test, desktop))]
mod tests {
    use super::{as_given, copy_new, disk_room, is_saving, plain_name, same_files, swap_in, is_version};
    #[test]
    fn room_on_a_drive() {
        let (free, total) = disk_room(&std::env::temp_dir()).expect("the temporary folder is on a drive");
        assert!(total > 0 && free <= total);
        assert!(disk_room(std::path::Path::new("/no/such/folder/anywhere")).is_none());
    }
    fn room(name: &str) -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("intext-{name}-{}-{:?}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }
    // Only a hidden .saving file in the same folder is ever allowed or swapped in
    #[test]
    fn the_saving_file() {
        let p = std::path::Path::new("/a/b/Night Owl.fountain");
        assert!(is_saving(p, std::path::Path::new("/a/b/.Night Owl.fountain.saving")));
        for bad in ["/a/b/Night Owl.fountain", "/a/b/Other.fountain", "/a/b/.Other", "/a/.Night Owl.fountain.saving", "/a/b/c/.x.saving", "/a/b/x.saving", "/"] {
            assert!(!is_saving(p, std::path::Path::new(bad)), "{bad}");
        }
    }
    #[test]
    fn a_save_replaces_the_file() {
        let d = room("save");
        let (f, t) = (d.join("A.fountain"), d.join(".A.fountain.saving"));
        for text in ["first", "second"] {
            std::fs::write(&t, text).unwrap();
            swap_in(&f, &t, |_| false).unwrap(); // (not a link: nothing more to ask)
            assert_eq!(std::fs::read_to_string(&f).unwrap(), text);
            assert!(!t.exists());
        }
        assert!(swap_in(&f, &t, |_| true).is_err(), "nothing to finish");
        assert_eq!(std::fs::read_to_string(&f).unwrap(), "second");
    }
    #[cfg(unix)]
    #[test]
    fn a_save_keeps_permissions_and_follows_links() {
        use std::os::unix::fs::PermissionsExt;
        let d = room("keep");
        let (f, t, l) = (d.join("real/A.fountain"), d.join(".L.fountain.saving"), d.join("L.fountain"));
        std::fs::create_dir(d.join("real")).unwrap();
        std::fs::write(&f, "old").unwrap();
        std::fs::set_permissions(&f, std::fs::Permissions::from_mode(0o600)).unwrap();
        std::os::unix::fs::symlink("real/A.fountain", &l).unwrap();
        // a file there that's nothing to do with this save
        std::fs::write(d.join("real/.A.fountain.0.saving"), "someone's").unwrap();
        std::fs::write(&t, "new").unwrap();
        assert!(swap_in(&l, &t, |_| false).is_err(), "a link to somewhere InText may not write");
        assert_eq!(std::fs::read_to_string(&f).unwrap(), "old");
        swap_in(&l, &t, |p| p.ends_with("real/A.fountain")).unwrap();
        assert_eq!(std::fs::read_to_string(&f).unwrap(), "new");
        assert!(std::fs::symlink_metadata(&l).unwrap().file_type().is_symlink() && !t.exists());
        assert_eq!(std::fs::metadata(&f).unwrap().permissions().mode() & 0o777, 0o600);
        assert_eq!(std::fs::read_dir(d.join("real")).unwrap().count(), 2);
        assert_eq!(std::fs::read_to_string(d.join("real/.A.fountain.0.saving")).unwrap(), "someone's");
    }
    // (a drive without tags, as some temporary folders are, has nothing to keep)
    #[cfg(target_os = "linux")]
    #[test]
    fn a_save_keeps_tags() {
        use std::os::unix::ffi::OsStrExt;
        let d = room("tags");
        let (f, t) = (d.join("A.fountain"), d.join(".A.fountain.saving"));
        std::fs::write(&f, "old").unwrap();
        std::fs::write(&t, "new").unwrap();
        let (c, k) = (std::ffi::CString::new(f.as_os_str().as_bytes()).unwrap(), c"user.xdg.tags");
        if unsafe { libc::setxattr(c.as_ptr(), k.as_ptr(), b"Draft".as_ptr().cast(), 5, 0) } != 0 {
            println!("no tags on this drive: not checked");
            return;
        }
        swap_in(&f, &t, |_| false).unwrap();
        let mut v = [0u8; 16];
        let n = unsafe { libc::getxattr(c.as_ptr(), k.as_ptr(), v.as_mut_ptr().cast(), v.len()) };
        assert_eq!((n, &v[..5]), (5, &b"Draft"[..]));
    }
    #[test]
    fn only_plain_version_numbers() {
        assert!(is_version("0.49.0") && is_version("1.10.3"));
        for bad in ["", "0.49", "0.49.0-beta.1", "v0.49.0", "0.49.0/../../x", "0..1", "0.49.12345"] {
            assert!(!is_version(bad), "{bad}");
        }
    }
    // Rename and Make a Bible: only a plain name, trimmed
    #[test]
    fn plain_names_only() {
        assert_eq!(plain_name("  Night Owl  ").as_deref(), Some("Night Owl"));
        for bad in ["", "   ", ".hidden", "a/b", "a\\b", "C:", "what?", "a*", "\"q\"", "<x>", "a|b", "tab\there", ".."] {
            assert_eq!(plain_name(bad), None, "{bad:?} is refused");
        }
    }
    // A new name comes back in the page's own spelling of the path, not the canonical one
    #[test]
    fn new_paths_keep_the_given_spelling() {
        let d = std::path::Path::new("/real/place/Night Owl copy");
        assert_eq!(as_given("/w/Night Owl", d), "/w/Night Owl copy");
        assert_eq!(as_given("/w/Night Owl/", d), "/w/Night Owl copy");
        assert_eq!(as_given("/w/Draft.fountain", std::path::Path::new("/x/Final.fountain")), "/w/Final.fountain");
    }
    // Duplicate: everything copied, a symlink not followed, and never written over anything already there
    #[test]
    fn duplicates_never_write_over() {
        let root = std::env::temp_dir().join(format!("intext-dup-{}", std::process::id()));
        let a = root.join("Night Owl");
        std::fs::create_dir_all(a.join(".binder/backups")).unwrap();
        std::fs::write(a.join("Pilot.fountain"), "INT. DINER").unwrap();
        std::fs::write(a.join(".binder/backups/Pilot 1.fountain"), "old").unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink("/etc", a.join("elsewhere")).unwrap();
        let b = root.join("Night Owl copy");
        copy_new(&a, &b).unwrap();
        assert!(same_files(&a, &b), "everything in it is copied");
        assert!(!b.join("elsewhere").exists(), "a symlink isn't followed");
        assert!(copy_new(&a, &b).is_err(), "a folder already there isn't copied into");
        std::fs::write(root.join("Taken.fountain"), "mine").unwrap();
        assert!(copy_new(&a.join("Pilot.fountain"), &root.join("Taken.fountain")).is_err());
        assert_eq!(std::fs::read_to_string(root.join("Taken.fountain")).unwrap(), "mine", "a file already there is never written over");
        let _ = std::fs::remove_dir_all(&root);
    }
    #[test]
    fn copies_must_match_byte_for_byte() {
        let root = std::env::temp_dir().join(format!("intext-same-{}", std::process::id()));
        let (a, b) = (root.join("a"), root.join("b"));
        for d in [&a, &b] {
            std::fs::create_dir_all(d.join(".binder/backups")).unwrap();
            std::fs::write(d.join("Pilot.fountain"), "INT. DINER - NIGHT\n\nRain.\n").unwrap();
            std::fs::write(d.join(".binder/backups/Pilot 1.fountain"), vec![7u8; 200_000]).unwrap();
        }
        assert!(same_files(&a, &b), "an exact copy matches");
        std::fs::write(b.join("Extra.md"), "more").unwrap();
        assert!(same_files(&a, &b), "the copy may hold more");
        let mut damaged = vec![7u8; 200_000];
        damaged[150_000] = 8;
        std::fs::write(b.join(".binder/backups/Pilot 1.fountain"), damaged).unwrap();
        assert!(!same_files(&a, &b), "a file the same size but one byte different doesn't match");
        std::fs::write(b.join(".binder/backups/Pilot 1.fountain"), vec![7u8; 200_000]).unwrap();
        std::fs::remove_file(b.join("Pilot.fountain")).unwrap();
        assert!(!same_files(&a, &b), "a missing file doesn't match");
        let _ = std::fs::remove_dir_all(&root);
    }
}
