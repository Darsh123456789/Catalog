# Sound during a call: CallKit and a call that lives in a web page

Researched 29 December 2026, in Apple's documentation and forums, WebKit's source at commit `92694c3`, and the source of Element X, a chat app that ran its calls in a web view the way we do. None of this has been tried on a real iPhone with Catalogs. "Known" below means someone credible showed it. "Likely" means it follows from the source.

## The short answer

**CallKit can't hold a call whose sound comes from a web page. Not reliably, on any iOS version.** It can make the phone ring, and then hand the call to the page. That's what this code does.

| | With this code |
|---|---|
| Rings like a phone call, locked or not | Yes |
| Answer, unlock, and talk in Catalogs | Yes, about a second after Catalogs is on the screen |
| Answer and talk **without unlocking** | **No.** The page can't open the microphone until it's visible |
| Lock the phone or switch apps mid-call | Should keep going (see "Background" below) |
| Mute and hang up from the lock screen or the green call pill | **No.** CallKit has let go by then. Use the buttons in Catalogs |
| Calls you make show on the system call screen | **No**, for the same reason |
| A normal phone call arriving mid-call | Interrupts ours, and the page may have to reopen the microphone |

The proper fix is to move the call's sound out of the page and into native code. That's a separate, larger job, described at the end.

## Why they can't share

1. A web view plays and records in **another process** (WebKit's GPU process), with its own `AVAudioSession`. WebKit sets the category, mode and route there itself. Our app can't reach that session. ([AudioSessionIOS.mm](https://github.com/WebKit/WebKit/blob/92694c385fddb2d92dfa0f453e702cf2dd7bfc2b/Source/WebCore/platform/audio/ios/AudioSessionIOS.mm))
2. When a CallKit call is active, iOS turns on the audio session **of our app's process**, at high priority. That interrupts the page's session, the way a phone call interrupts music.
3. An Apple engineer, Kevin Elliott, went through exactly this in [thread 767949](https://developer.apple.com/forums/thread/767949). His view is that the two weren't designed to work together, that anything that does work is luck, and that an app which needs background calls shouldn't run them in a web view.

Two tempting tricks don't work:
- **Never fulfilling the start action**, so CallKit doesn't touch the sound. He says the call is only half made and its action times out after about ten minutes. The developer in that thread [later wrote](https://origin-devforums.apple.com/forums/profile/stefanc) that it stopped being an option after iOS 18.
- **Muting or holding the CallKit call.** The same developer tried it, and it didn't help.

## What current apps do

- **Element X** rings with CallKit, fulfills the answer, ends the CallKit call a moment later, and opens the web call. It never tells CallKit about a web call after that. ([ElementCallManager.swift](https://github.com/element-hq/element-x-ios/blob/de931f543aa1b80bf00e5e6ff780af7939d247a0/ElementX/Sources/Services/ElementCall/ElementCallManager.swift)) It's now building native calls behind a setting, and in that mode CallKit keeps the call.
- **Hush**, a messenger built with Capacitor like ours, keeps its page and signaling in the web view but runs the **sound in a native Swift plugin**, with CallKit holding the call. ([thread 852594](https://developer.apple.com/forums/thread/852594))

I followed Element X's idea and wrote the code from scratch. Their license (AGPL) wouldn't allow copying.

## What our code does, step by step

1. The VoIP push arrives. `CatalogsCalls.swift` reports the call to CallKit before the method returns.
2. **It always says it's a video call**, even when it isn't. iOS keeps an answered voice call on the lock screen and leaves the app in the background, where there's no page to take it. For a video call it asks the person to unlock, then opens the app. Element X [found the same](https://github.com/element-hq/element-x-ios/pull/5366). The page still gets the true value in `video`.
3. They answer. We fulfill the action and wait for Catalogs to be in front.
4. 0.6 seconds later we end the CallKit call. 0.4 seconds after that the page gets `call` with `action: "answer"`. Both pauses are careful guesses. If the page's first `getUserMedia` fails, make them longer.
5. If Catalogs isn't in front within 30 seconds, the call ends and the page gets `decline`.

I don't configure or activate the app's own audio session anywhere in this mode. Doing so would interrupt the page.

## Each part of the sound

**Background and lock screen.** WebKit mutes the microphone when a page is hidden, unless the app's `Info.plist` has `audio` in `UIBackgroundModes` ([the exact check](https://github.com/WebKit/WebKit/blob/92694c385fddb2d92dfa0f453e702cf2dd7bfc2b/Source/WebCore/platform/mediastream/cocoa/RealtimeMediaSourceCenterCocoa.mm#L35)). `changes.patch` adds it, and it needs no Apple account, so it helps the calls you have today. A developer confirmed the fix in [WebKit bug 233419](https://bugs.webkit.org/show_bug.cgi?id=233419), with the screen off too. While a page is recording or playing, WebKit also keeps its processes awake (`updateThrottleState` in `WebPageProxy.cpp`). Reports conflict, though: in [thread 689182](https://developer.apple.com/forums/thread/689182) some people still lost the microphone, and that thread starts at iOS 14. Test this one early.

**Starting in the background.** Impossible. WebKit holds `getUserMedia` until the page is visible ([MediaDevices.cpp](https://github.com/WebKit/WebKit/blob/92694c385fddb2d92dfa0f453e702cf2dd7bfc2b/Source/WebCore/Modules/mediastream/MediaDevices.cpp#L211)). Apple also says an app in the background can't start recording unless CallKit did it.

**Camera.** It stops when Catalogs isn't in front. iOS does that to every web view, and there's no setting for it.

**Speaker or earpiece.** WebKit sends a call to the speaker by default. Native code can't change it, because it isn't our session. The page may be able to: recent WebKit lists the iPhone's speakers as `audiooutput` devices and lets a page choose with `setSinkId`. Offer the button only if `"setSinkId" in HTMLMediaElement.prototype` and `enumerateDevices()` gives more than one `audiooutput`. I couldn't tell which iOS version first shipped the earpiece choice, so check on a phone. Control Center can also change where the sound goes.

**Bluetooth and AirPods.** WebKit asks for Bluetooth itself when it records, so AirPods should be used without any work from us. Their buttons won't hang up, as that's a CallKit feature.

**Interruptions.** When a normal phone call comes in, iOS interrupts WebKit's session and the microphone track fires `mute`. WebKit tries to pick up afterward, and that isn't guaranteed. The page should listen for `mute` and `unmute` on the microphone track, and when the page is visible and the track has been muted for a couple of seconds, call `getUserMedia` again and `replaceTrack`. That's a change to `lib/line.ts`, so it's for the main chat.

**The ringing in the page.** `ring()` in `lib/line.ts` plays through the page. On an iPhone with a VoIP token the phone rings as well, so the page should stay quiet. See `NOTES.md`.

## The other mode

The `CATALOGS_CALLS` build setting can be `stay` instead of `handover`. CallKit then keeps the call from start to finish, with outgoing calls, mute and hang up from the lock screen, and every event in the agreement. **With the call in the web page, expect no sound.** It's there for two reasons: to try on a real phone in case a newer iOS behaves better, and because it's what a native call would need.

## If you want real phone calls

Keep the page, the buttons and the signaling. Move only the WebRTC connection into Swift, with a maintained build of WebRTC such as [stasel/WebRTC](https://github.com/stasel/WebRTC), which is what Hush uses. The page would pass offers, answers and candidates across the bridge where `lib/line.ts` now has an `RTCPeerConnection`. Then `stay` works as Apple intended: answering without unlocking, mute, hang up and Recents, all on the system screen. Voice only is the smaller job. Video also needs a native view over the page, and the filters in `lib/lens.ts` would have to be redone.

If calls matter a lot to Catalogs, that's the direction I'd pick. The handover is a fair first version.

## The fallback if the handover disappoints

Don't use PushKit at all. Send a call as an ordinary `news` notification, at priority 10, with `url: /booth/<id>`. It buzzes once and doesn't ring, but it's simple, and Apple suggests it in the thread above for apps whose calls start in the foreground. To do it, leave `voipToken` out on the server. Nothing in the app has to change.
