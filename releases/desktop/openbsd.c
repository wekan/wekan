/* OpenBSD's X sets include Athena on both amd64 and arm64. Keep the same
 * server, settings and writable paths as the command line launcher. */
#include <X11/Intrinsic.h>
#include <X11/StringDefs.h>
#include <X11/Shell.h>
#include <X11/Xaw/AsciiText.h>
#include <X11/Xaw/Box.h>
#include <X11/Xaw/Command.h>
#include <X11/Xaw/Label.h>
#include <X11/Xaw/Form.h>
#include <X11/Xatom.h>
#include <X11/Xaw/MenuButton.h>
#include <X11/Xaw/SimpleMenu.h>
#include <X11/Xaw/SmeBSB.h>
#include <X11/Xaw/AsciiSink.h>
#include <sys/socket.h>
#include <locale.h>
#include "openbsd.h"
#include <sys/wait.h>
#include <fcntl.h>
#include <limits.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

static XtAppContext app;
static Widget status, logs, address;
static pid_t server, browser;
static int output = -1, stopping, restart, firstLine;
static char history[32768];
static volatile sig_atomic_t closing;

static void quit(int sig) { (void)sig; closing = 1; }

static void append(const char *text) {
    size_t n = strlen(text), used = strlen(history);
    if (used + n >= sizeof history) {
        size_t keep = sizeof history / 2;
        memmove(history, history + used - keep, keep + 1);
    }
    strlcat(history, text, sizeof history);
    XtVaSetValues(logs, XtNstring, history, NULL);
    XawTextSetInsertionPoint(logs, (XawTextPosition)strlen(history));
}

enum { PORT, URL, TLS, DB, CONNECTION, TOKEN, LANGUAGE, APP, FERRET, CADDY, COUNT };
enum { LOG, STORAGE, LANG, SETTINGS };
static Widget pages[4], field[COUNT], labels[txCount], component;
static const char *single;
static size_t language;
static int loaded;
static pid_t action;
static int actionLog;

static const char *value(Widget w) {
    char *s;
    XtVaGetValues(w, XtIsSubclass(w, asciiTextWidgetClass) ? XtNstring : XtNlabel, &s, NULL);
    return s;
}

static void selectPage(int page);
static Widget dashboard, trayItems[4];
static const int trayLabels[] = {txDashboard, txLog, txStorage, txLanguage};

static void restore(Widget w, XtPointer data, XtPointer call) {
    (void)data; (void)call;
    for (int i = 1; i < 4; ++i)
        if (w == trayItems[i]) selectPage(i-1);
    XMapRaised(XtDisplay(dashboard), XtWindow(dashboard));
}

// A panel is optional. Leave the normal window usable on plain X11.
static void setupTray(Widget shell) {
    dashboard = shell;
    Display *d = XtDisplay(shell);
    XChangeProperty(d, XtWindow(shell), XInternAtom(d, "_NET_WM_ICON", False),
        XA_CARDINAL, 32, PropModeReplace, (const unsigned char *)icon, XtNumber(icon));
    char selection[64];
    snprintf(selection, sizeof selection, "_NET_SYSTEM_TRAY_S%d", DefaultScreen(d));
    Window panel = XGetSelectionOwner(d, XInternAtom(d, selection, False));
    if (panel == None) return;

    Widget tray = XtVaCreatePopupShell("WeKan", overrideShellWidgetClass, shell,
        XtNwidth, 24, XtNheight, 24, NULL);
    Widget b = XtVaCreateManagedWidget("WeKan", menuButtonWidgetClass, tray,
        XtNwidth, 24, XtNheight, 24, XtNborderWidth, 0, XtNresize, False, NULL);
    Widget menu = XtVaCreatePopupShell("menu", simpleMenuWidgetClass, b, NULL);
    for (int i = 0; i < 4; ++i) {
        trayItems[i] = XtVaCreateManagedWidget("item", smeBSBObjectClass, menu,
            XtNinternational, True, XtNlabel, langs[language].labels[trayLabels[i]], NULL);
        XtAddCallback(trayItems[i], XtNcallback, restore, NULL);
    }
    XtOverrideTranslations(b, XtParseTranslationTable(
        "<Btn1Down>: set() notify() unset()\n<Btn3Down>: PopupMenu()"));
    XtAddCallback(b, XtNcallback, restore, NULL);
    XtRealizeWidget(tray);
    Window window = XtWindow(tray);
    Pixmap image = XCreatePixmap(d, window, 24, 24, DefaultDepth(d, DefaultScreen(d)));
    GC gc = XCreateGC(d, image, 0, NULL);
    for (int i = 0; i < 24*24; ++i) {
        XSetForeground(d, gc, icon[i+2] & 0xffffff);
        XDrawPoint(d, image, gc, i%24, i/24);
    }
    XFreeGC(d, gc);
    XtVaSetValues(b, XtNbitmap, image, NULL);
    Atom embed = XInternAtom(d, "_XEMBED_INFO", False);
    unsigned long info[] = {0, 1};
    XChangeProperty(d, window, embed, embed, 32, PropModeReplace, (unsigned char *)info, 2);
    XEvent msg = {0};
    msg.xclient.type = ClientMessage;
    msg.xclient.window = panel;
    msg.xclient.message_type = XInternAtom(d, "_NET_SYSTEM_TRAY_OPCODE", False);
    msg.xclient.format = 32;
    msg.xclient.data.l[2] = window; /* SYSTEM_TRAY_REQUEST_DOCK */
    XSendEvent(d, panel, False, NoEventMask, &msg);
}

static void translate(void) {
    for (int i = 0; i < 4; ++i)
        if (trayItems[i]) XtVaSetValues(trayItems[i], XtNlabel, langs[language].labels[trayLabels[i]], NULL);
    for (int i = 0; i < txCount; ++i) {
        if (!labels[i]) continue;
        const char *caption = langs[language].labels[i];
        if (!strcmp(langs[language].code, "en") && (i == txRun || i == txRestart ||
            i == txStop || i == txExit || i == txOpen || i == txLog)) caption = XtName(labels[i]);
        XtVaSetValues(labels[i], XtNlabel, caption, NULL);
    }
    XtVaSetValues(field[LANGUAGE], XtNlabel, langs[language].name, NULL);
}

static void selectPage(int page) {
    for (int i = 0; i < 4; ++i) XtSetMappedWhenManaged(pages[i], i == page);
}

static int configure(int save) {
    int fd[2], code;
    char buf[16384];
    if (save && !loaded) { append("Cannot overwrite unread settings.\n"); return 0; }
    if (socketpair(AF_UNIX, SOCK_STREAM, 0, fd)) return 0;
    pid_t pid = fork();
    if (pid == 0) {
        close(fd[0]);
        dup2(fd[1], STDIN_FILENO);
        dup2(fd[1], STDOUT_FILENO);
        if (save) dup2(fd[1], STDERR_FILENO);
        close(fd[1]);
        execl(single ? "./bin/node" : "./bundle/node", "node", "--jitless",
            "-e", bridge, save ? "write" : "read", (char *)NULL);
        _exit(1);
    }
    close(fd[1]);
    if (pid < 0) { close(fd[0]); return 0; }
    if (save) {
        for (int i = 0; i < COUNT; ++i) {
            const char *s = i == LANGUAGE ? langs[language].code : value(field[i]);
            if (send(fd[0], s, strlen(s)+1, MSG_NOSIGNAL) != (ssize_t)strlen(s)+1) break;
        }
    }
    shutdown(fd[0], SHUT_WR);
    size_t n = 0;
    ssize_t len;
    while ((len = read(fd[0], buf+n, sizeof buf-1-n)) > 0) n += len;
    buf[n] = 0;
    close(fd[0]);
    if (waitpid(pid, &code, 0) != pid || !WIFEXITED(code) || WEXITSTATUS(code)) {
        selectPage(LOG);
        append(save ? "Cannot save settings.\n" : "Cannot read settings.\n");
        if (save && n) append(buf);
        return 0;
    }
    if (save) {
        XtVaSetValues(field[CONNECTION], XtNstring, "", NULL);
        XtVaSetValues(field[TOKEN], XtNstring, "", NULL);
        append("Saved settings.\n");
        return 1;
    }
    char *s = buf;
    for (int i = 0; i < COUNT; ++i) {
        if (s >= buf+n || !memchr(s, 0, buf+n-s)) return 0;
        if (i == LANGUAGE) {
            const char *locale = *s ? s : setlocale(LC_CTYPE, NULL);
            for (size_t j = 0; j < XtNumber(langs); ++j) {
                size_t size = strlen(langs[j].code);
                if (!strncmp(locale, langs[j].code, size) &&
                    (!locale[size] || locale[size] == '_' || locale[size] == '.')) language = j;
            }
        } else {
            XtVaSetValues(field[i], XtIsSubclass(field[i], asciiTextWidgetClass)
                ? XtNstring : XtNlabel, s, NULL);
        }
        s += strlen(s)+1;
    }
    return 1;
}

static void runAction(const char *cmd) {
    if (action) return;
    if (!strcmp(cmd, "--install-service") && !configure(1)) return;
    const char *part = value(component);
    int fd[2];
    if (pipe(fd) < 0) return;
    if (fcntl(fd[0], F_SETFL, O_NONBLOCK) < 0) {
        close(fd[0]); close(fd[1]); return;
    }
    action = fork();
    if (!action) {
        close(fd[0]);
        dup2(fd[1], STDOUT_FILENO);
        dup2(fd[1], STDERR_FILENO);
        close(fd[1]);
        if (single) {
            if (!strcmp(cmd, "--install-service") || !strcmp(cmd, "--remove-service"))
                execl(single, single, "autostart", cmd[2]=='i' ? "install" : "remove", (char *)NULL);
            else execl(single, single, cmd, part, (char *)NULL);
        } else execl("./bundle/node", "node", "--jitless", "./bundle/run-wekan.cjs",
            cmd, part, (char *)NULL);
        _exit(1);
    }
    close(fd[1]);
    actionLog = fd[0];
    fcntl(actionLog, F_SETFD, FD_CLOEXEC);
    if (action < 0) { close(actionLog); action = 0; append("Cannot start action.\n"); }
    selectPage(LOG);
}

static void launch(void) {
    if (server || !configure(1)) return;
    selectPage(LOG);
    int fd[2];
    if (pipe(fd) < 0) { append("Cannot open log pipe\n"); return; }
    if (fcntl(fd[0], F_SETFL, O_NONBLOCK) < 0) {
        close(fd[0]); close(fd[1]); append("Cannot read live logs\n"); return;
    }
    pid_t pid = fork();
    if (pid == 0) {
        if (setpgid(0, 0) < 0) _exit(1);
        close(fd[0]);
        dup2(fd[1], STDOUT_FILENO);
        dup2(fd[1], STDERR_FILENO);
        close(fd[1]);
        if (single) execl(single, single, "start", (char *)NULL);
        else execl("./scripts/start-wekan.sh", "start-wekan.sh", (char *)NULL);
        perror("scripts/start-wekan.sh");
        _exit(1);
    }
    close(fd[1]);
    if (pid < 0) { close(fd[0]); append("Cannot launch WeKan\n"); return; }
    setpgid(pid, pid);
    server = pid;
    firstLine = 1;
    output = fd[0];
    fcntl(output, F_SETFD, FD_CLOEXEC);
    XtVaSetValues(status, XtNlabel, "Started", NULL);
}

static void stop(void) {
    if (!server || stopping) return;
    XtVaSetValues(status, XtNlabel, "Stopping", NULL);
    kill(-server, SIGTERM);
    stopping = 1;
}

static void tick(XtPointer data, XtIntervalId *id) {
    (void)data; (void)id;
    if (server) {
        char buf[4097];
        int result;
        for (int i = 0; i < 16; ++i) {
            ssize_t n = read(output, buf, sizeof buf - 1);
            if (n <= 0) break;
            buf[n] = 0;
            // The settings launcher prints the configured URL before
            // starting any service. Never follow links from server logs.
            if (firstLine && !strncmp(buf, "Open: ", 6)) {
                size_t len = strcspn(buf + 6, "\r\n");
                if (len && len < 4090) {
                    char url[4096];
                    memcpy(url, buf + 6, len);
                    url[len] = 0;
                    XtVaSetValues(address, XtNstring, url, NULL);
                }
            }
            firstLine = 0;
            append(buf);
        }
        if (waitpid(server, &result, WNOHANG) == server) {
            if (!stopping && (!WIFEXITED(result) || WEXITSTATUS(result)))
                append("\nWeKan exited with an error.\n");
            close(output);
            output = -1;
            server = stopping = 0;
            XtVaSetValues(status, XtNlabel, "Stopped", NULL);
            if (restart && !closing) launch();
            restart = 0;
        } else if (stopping && ++stopping == 51) kill(-server, SIGKILL);
    }
    int code;
    if (action) {
        char buf[4097];
        ssize_t n;
        while ((n = read(actionLog, buf, sizeof buf-1)) > 0) {
            buf[n] = 0;
            append(buf);
        }
    }
    if (action && waitpid(action, &code, WNOHANG) == action) {
        append(WIFEXITED(code) && WEXITSTATUS(code) == 0 ? "Action completed.\n" : "Action failed.\n");
        close(actionLog);
        action = 0;
    }
    if (browser && waitpid(browser, &code, WNOHANG) == browser) {
        if (!WIFEXITED(code) || WEXITSTATUS(code))
            append("Open the address above in your browser.\n");
        browser = 0;
    }
    if (closing) {
        if (!server && !action) exit(0);
        stop();
    }
    XtAppAddTimeOut(app, 200, tick, NULL);
}

static void click(Widget w, XtPointer data, XtPointer call) {
    (void)data; (void)call;
    const char *name = XtName(w);
    if (!strcmp(name, "Save")) configure(1);
    if (!strcmp(name, "Start")) launch();
    if (!strcmp(name, "Stop")) { restart = 0; stop(); }
    if (!strcmp(name, "Restart") && server) { restart = 1; stop(); }
    if (!strcmp(name, "Logs")) selectPage(LOG);
    if (!strcmp(name, "Storage")) selectPage(STORAGE);
    if (!strcmp(name, "Language")) selectPage(LANG);
    if (!strcmp(name, "Settings")) selectPage(SETTINGS);
    if (!strcmp(name, "<") || !strcmp(name, ">") || w == field[LANGUAGE]) {
        language = (language + (!strcmp(name, "<") ? XtNumber(langs)-1 : 1)) % XtNumber(langs);
        translate();
    }
    if (w == field[TLS]) XtVaSetValues(w, XtNlabel, !strcmp(value(w), "off") ?
        "local" : !strcmp(value(w), "local") ? "public" : "off", NULL);
    if (w == component) XtVaSetValues(w, XtNlabel, !strcmp(value(w), "wekan") ?
        "ferretdb" : !strcmp(value(w), "ferretdb") ? "caddy" : "wekan", NULL);
    for (int i = APP; i <= CADDY; ++i)
        if (w == field[i]) XtVaSetValues(w, XtNlabel, !strcmp(value(w), "yes") ? "no" : "yes", NULL);
    if (!strncmp(name, "--", 2)) runAction(name);
    if (!strcmp(name, "Exit")) closing = 1;
    if (!strcmp(name, "Open")) {
        char *url;
        XtVaGetValues(address, XtNstring, &url, NULL);
        if (strncmp(url, "http://", 7) && strncmp(url, "https://", 8)) return;
        if (browser) return;
        pid_t pid = fork();
        if (pid > 0) browser = pid;
        if (pid == 0) {
            execlp("xdg-open", "xdg-open", url, (char *)NULL);
            execlp("firefox", "firefox", url, (char *)NULL);
            execlp("chrome", "chrome", url, (char *)NULL);
            _exit(1);
        }
    }
}

static Widget button(Widget box, const char *name, int id, int width) {
    Widget b = XtVaCreateManagedWidget(name, commandWidgetClass, box, XtNwidth, width,
        XtNinternational, True, XtNresize, False, NULL);
    if (id >= 0) labels[id] = b;
    XtAddCallback(b, XtNcallback, click, NULL);
    return b;
}

static Widget row(Widget box, const char *name, int id) {
    Widget line = XtVaCreateManagedWidget("row", boxWidgetClass, box,
        XtNwidth, 765, XtNborderWidth, 0, NULL);
    Widget label = XtVaCreateManagedWidget(name, labelWidgetClass, line,
        XtNinternational, True, XtNwidth, 165, XtNborderWidth, 0, NULL);
    if (id >= 0) labels[id] = label;
    return line;
}

static Widget input(Widget line, int width, int hidden) {
    return XtVaCreateManagedWidget("input", asciiTextWidgetClass, line, XtNwidth, width,
        XtNeditType, XawtextEdit, XtNecho, !hidden, NULL);
}

static void controls(Widget shell) {
    Widget box = XtVaCreateManagedWidget("controls", boxWidgetClass, shell, XtNwidth, 810, NULL);
    status = XtVaCreateManagedWidget("Stopped", labelWidgetClass, box, XtNwidth, 85, NULL);
    button(box, "Save", txSave, 80);
    button(box, "Start", txRun, 85);
    button(box, "Stop", txStop, 80);
    button(box, "Restart", txRestart, 130);
    button(box, "Open", txOpen, 90);
    button(box, "Settings", txSettings, 110);
    button(box, "Exit", txExit, 78);
    Widget line = row(box, "Port", txPort);
    field[PORT] = input(line, 82, 0);
    labels[txPublicURL] = XtVaCreateManagedWidget("Public URL", labelWidgetClass, line,
        XtNwidth, 120, XtNinternational, True, NULL);
    address = field[URL] = input(line, 355, 0);
    button(box, "Logs", txLog, 240);
    button(box, "Storage", txStorage, 240);
    button(box, "Language", txLanguage, 240);
    Widget form = XtVaCreateManagedWidget("pages", formWidgetClass, box,
        XtNwidth, 795, XtNheight, 420, NULL);
    logs = pages[LOG] = XtVaCreateManagedWidget("logs", asciiTextWidgetClass, form,
        XtNeditType, XawtextRead, XtNscrollVertical, XawtextScrollAlways,
        XtNwrap, XawtextWrapLine, XtNwidth, 780, XtNheight, 405, NULL);
    for (int i = STORAGE; i <= SETTINGS; ++i)
        pages[i] = XtVaCreateManagedWidget("tab", boxWidgetClass, form,
            XtNwidth, 780, XtNheight, 405, XtNmappedWhenManaged, False, NULL);
    const char *dirs[] = {"", "/db", "/attachments", "/avatars", "/logs", "/backup"};
    const int ids[] = {txDataDir, txDatabase, txAttachments, txAvatars, -1, -1};
    for (size_t i = 0; i < XtNumber(dirs); ++i) {
        char path[PATH_MAX];
        snprintf(path, sizeof path, "%s%s", getenv("WRITABLE_PATH"), dirs[i]);
        line = row(pages[STORAGE], dirs[i], ids[i]);
        XtVaCreateManagedWidget("path", asciiTextWidgetClass, line, XtNeditType, XawtextRead,
            XtNstring, path, XtNwidth, 565, XtNheight, 46, XtNwrap, XawtextWrapLine, NULL);
    }
    line = row(pages[LANG], "Language", -1);
    button(line, "<", -1, 50);
    field[LANGUAGE] = button(line, "Next", -1, 350);
    button(line, ">", -1, 50);
    Widget page = pages[SETTINGS];
    field[TLS] = button(row(page, "HTTPS", -1), "off", -1, 180);
    field[DB] = input(row(page, "Database", txOther), 220, 0);
    field[CONNECTION] = input(row(page, "Connection", txConnection), 550, 1);
    field[TOKEN] = input(row(page, "Token", txToken), 550, 1);
    labels[txKeepSecret] = XtVaCreateManagedWidget("secret", labelWidgetClass, page,
        XtNinternational, True, XtNwidth, 750, NULL);
    line = row(page, "Auto update", txAutomatic);
    const char *names[] = {"wekan", "ferretdb", "caddy"};
    for (int i = 0; i < 3; ++i) {
        XtVaCreateManagedWidget(names[i], labelWidgetClass, line, XtNwidth, 85, NULL);
        field[APP+i] = button(line, "no", -1, 65);
    }
    line = row(page, "Update", -1);
    component = button(line, "wekan", -1, 120);
    button(line, "--check", txCheck, 185);
    button(line, "--update", txDownload, 185);
    line = row(page, "Service", -1);
    button(line, "--install-service", txInstall, 225);
    button(line, "--remove-service", txRemove, 225);
    for (size_t i = 0; i < XtNumber(langs); ++i)
        if (!strcmp(langs[i].code, "en")) language = i;
    loaded = configure(0);
    translate();
}

int main(int argc, char **argv) {
    char path[PATH_MAX], data[PATH_MAX];
    if (!realpath(argv[0], path)) { perror(argv[0]); return 1; }
    *strrchr(path, '/') = 0;
    single = getenv("WEKAN_DESKTOP_SEA");
    if (single && !getenv("WEKAN_DESKTOP_APP")) return 1;
    if (chdir(single ? getenv("WEKAN_DESKTOP_APP") : path) ||
        access(single ? single : "scripts/start-wekan.sh", X_OK)) {
        perror("WeKanDesktop needs scripts/start-wekan.sh"); return 1;
    }
    if (argc == 2 && !strcmp(argv[1], "--check")) return 0;
    if (!getenv("WRITABLE_PATH") || !*getenv("WRITABLE_PATH")) {
        if (snprintf(data, sizeof data, "%s/%s", path, access("wekan-files", F_OK) ?
            "files" : "wekan-files") >= (int)sizeof data || setenv("WRITABLE_PATH", data, 1)) return 1;
    }
    if (getenv("WEKAN_NO_UI") && !strcmp(getenv("WEKAN_NO_UI"), "1")) {
        if (single) execl(single, single, "start", (char *)NULL);
        else execl("./scripts/start-wekan.sh", "start-wekan.sh", (char *)NULL);
        perror("scripts/start-wekan.sh");
        return 1;
    }
    if (!getenv("DISPLAY")) {
        fprintf(stderr, "WeKanDesktop needs X11. For a terminal use scripts/start-wekan.sh\n");
        return 1;
    }
    XtSetLanguageProc(NULL, NULL, NULL);
    Widget shell = XtVaAppInitialize(&app, "WeKanDesktop", NULL, 0, &argc, argv, NULL,
        XtNtitle, "WeKan Desktop", NULL);
    controls(shell);
    XtRealizeWidget(shell);
    setupTray(shell);
    Display *display = XtDisplay(shell);
    Atom closeWindow = XInternAtom(display, "WM_DELETE_WINDOW", False);
    XSetWMProtocols(display, XtWindow(shell), &closeWindow, 1);
    signal(SIGTERM, quit);
    signal(SIGINT, quit);
    signal(SIGHUP, quit);
    XtAppAddTimeOut(app, 200, tick, NULL);
    for (;;) {
        XEvent event;
        XtAppNextEvent(app, &event);
        if (event.type == ClientMessage && event.xclient.window == XtWindow(shell) &&
            (Atom)event.xclient.data.l[0] == closeWindow)
            XIconifyWindow(display, XtWindow(shell), DefaultScreen(display));
        else XtDispatchEvent(&event);
    }
}
