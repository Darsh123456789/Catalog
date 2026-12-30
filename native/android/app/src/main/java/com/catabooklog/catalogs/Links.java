package com.catabooklog.catalogs;

/** Works out which page of Catalogs an address means. Anything that isn't ours is null. */
final class Links {

    static final String SITE = "https://catabooklog.vercel.app";

    private Links() {}

    /** Takes "/booth/123" or the whole address, and gives back "/booth/123". */
    static String path(String address) {
        if (address == null || address.length() > 2000) return null;
        String path = address;
        if (path.startsWith(SITE)) {
            path = path.substring(SITE.length());
            if (path.isEmpty() || path.startsWith("?") || path.startsWith("#")) path = "/" + path;
        }
        // Browsers read "//somewhere" and "/\somewhere" as another site, and skip over tabs and new lines.
        if (!path.startsWith("/") || path.startsWith("//")) return null;
        for (int i = 0; i < path.length(); i++) {
            char letter = path.charAt(i);
            if (letter <= ' ' || letter == '\\' || letter == 127) return null;
        }
        return path;
    }

    /** The page alone, without anything after a ? or a #. */
    static String page(String path) {
        if (path == null) return "";
        String page = path.split("[?#]", 2)[0];
        return page.length() > 1 && page.endsWith("/") ? page.substring(0, page.length() - 1) : page;
    }

    static boolean isBooth(String path) {
        String page = page(path);
        return page.equals("/booth") || page.startsWith("/booth/");
    }
}
