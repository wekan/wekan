/* OpenBSD's X sets include Athena on both amd64 and arm64. Keep the same
 * server, settings and writable paths as the command line launcher. */
#include <X11/Intrinsic.h>
#include <X11/StringDefs.h>
#include <X11/Shell.h>
#include <X11/Xaw/AsciiText.h>
#include <X11/Xaw/Box.h>
#include <X11/Xaw/Command.h>
#include <X11/Xaw/Label.h>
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
static int output = -1, stopping, settings, firstLine;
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

static void launch(int configure) {
    int fd[2];
    if (server) return;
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
        execl("./scripts/start-wekan.sh", "start-wekan.sh",
            configure ? "--web-settings" : NULL, (char *)NULL);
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
    XtVaSetValues(status, XtNlabel, configure ? "Settings" : "Started", NULL);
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
            if (settings && !closing) launch(1);
            settings = 0;
        } else if (stopping && ++stopping == 51) kill(-server, SIGKILL);
    }
    int code;
    if (browser && waitpid(browser, &code, WNOHANG) == browser) {
        if (!WIFEXITED(code) || WEXITSTATUS(code))
            append("Open the address above in your browser.\n");
        browser = 0;
    }
    if (closing) {
        if (!server) exit(0);
        stop();
    }
    XtAppAddTimeOut(app, 200, tick, NULL);
}

static void click(Widget w, XtPointer data, XtPointer call) {
    (void)data; (void)call;
    const char *name = XtName(w);
    if (!strcmp(name, "Start")) launch(0);
    if (!strcmp(name, "Stop")) { settings = 0; stop(); }
    if (!strcmp(name, "Settings")) {
        if (server) { settings = 1; stop(); } else launch(1);
    }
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

int main(int argc, char **argv) {
    char path[PATH_MAX], url[4096];
    if (!realpath(argv[0], path)) { perror(argv[0]); return 1; }
    *strrchr(path, '/') = 0;
    if (chdir(path) || access("scripts/start-wekan.sh", X_OK)) {
        perror("WeKanDesktop needs scripts/start-wekan.sh"); return 1;
    }
    if (argc == 2 && !strcmp(argv[1], "--check")) return 0;
    if (getenv("WEKAN_NO_UI") && !strcmp(getenv("WEKAN_NO_UI"), "1")) {
        execl("./scripts/start-wekan.sh", "start-wekan.sh", (char *)NULL);
        perror("scripts/start-wekan.sh");
        return 1;
    }
    if (!getenv("DISPLAY")) {
        fprintf(stderr, "WeKanDesktop needs X11. For a terminal use scripts/start-wekan.sh\n");
        return 1;
    }
    if (getenv("ROOT_URL")) strlcpy(url, getenv("ROOT_URL"), sizeof url);
    else snprintf(url, sizeof url, "http://localhost:%s", getenv("PORT") ? getenv("PORT") : "8080");
    Widget shell = XtVaAppInitialize(&app, "WeKanDesktop", NULL, 0, &argc, argv, NULL,
        XtNtitle, "WeKan Desktop", NULL);
    Widget box = XtVaCreateManagedWidget("controls", boxWidgetClass, shell, XtNwidth, 800, NULL);
    status = XtVaCreateManagedWidget("Stopped", labelWidgetClass, box, XtNwidth, 90, NULL);
    const char *buttons[] = {"Start", "Stop", "Settings", "Open", "Exit"};
    for (size_t i = 0; i < XtNumber(buttons); ++i) {
        Widget b = XtVaCreateManagedWidget(buttons[i], commandWidgetClass, box, XtNwidth, 82, NULL);
        XtAddCallback(b, XtNcallback, click, NULL);
    }
    address = XtVaCreateManagedWidget("address", asciiTextWidgetClass, box,
        XtNeditType, XawtextEdit, XtNstring, url, XtNwidth, 785, NULL);
    logs = XtVaCreateManagedWidget("logs", asciiTextWidgetClass, box,
        XtNeditType, XawtextRead, XtNscrollVertical, XawtextScrollAlways,
        XtNwrap, XawtextWrapLine, XtNwidth, 785, XtNheight, 400, NULL);
    XtRealizeWidget(shell);
    Display *display = XtDisplay(shell);
    Atom closeWindow = XInternAtom(display, "WM_DELETE_WINDOW", False);
    XSetWMProtocols(display, XtWindow(shell), &closeWindow, 1);
    signal(SIGTERM, quit);
    signal(SIGINT, quit);
    signal(SIGHUP, quit);
    launch(0);
    XtAppAddTimeOut(app, 200, tick, NULL);
    for (;;) {
        XEvent event;
        XtAppNextEvent(app, &event);
        if (event.type == ClientMessage && (Atom)event.xclient.data.l[0] == closeWindow) closing = 1;
        else XtDispatchEvent(&event);
    }
}
