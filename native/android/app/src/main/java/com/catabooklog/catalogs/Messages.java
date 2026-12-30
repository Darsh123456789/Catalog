package com.catabooklog.catalogs;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

/** Where Google delivers what our server sends. The app always decides what to show. */
public class Messages extends FirebaseMessagingService {

    @Override
    public void onMessageReceived(RemoteMessage message) {
        // After signing out, a last message can still be on its way. It isn't for this person.
        if (!CatalogsPhone.isWanted(this)) return;
        Map<String, String> data = message.getData();
        String kind = data.get("kind");
        if ("call".equals(kind)) Calls.arrived(getApplicationContext(), data);
        else if ("hangup".equals(kind)) Calls.hungUp(getApplicationContext(), data.get("id"));
        else if ("news".equals(kind)) News.show(getApplicationContext(), data);
    }

    /** Google's address for this phone, which is what the page calls its token. */
    @Override
    public void onRegistered(String installationId) {
        CatalogsPhone.registered(getApplicationContext(), installationId);
    }
}
