package in.originstudy.app.focus;

import java.util.*;

final class FocusRules {
    static final int MAX = 720;

    static long deadline(long start, long elapsed, boolean watch, int minutes) {
        if (minutes < 1 || minutes > MAX || start <= 0 || elapsed < 0) return 0;
        long remaining = (watch ? MAX : minutes) * 60000L - elapsed;
        return remaining <= 0 ? 0 : start + remaining;
    }

    static boolean running(int savedBoot, int currentBoot, long start, long end, long now) {
        return currentBoot >= 0 && savedBoot == currentBoot && start > 0 && now >= start && now < end;
    }

    static Set<String> blocked(Set<String> apps, Set<String> essential, String rule, Set<String> selected) {
        Set<String> targets = new HashSet<>(apps);
        targets.removeAll(essential);
        if ("block".equals(rule)) targets.retainAll(selected);
        else if ("allow".equals(rule) && !Collections.disjoint(targets, selected)) targets.removeAll(selected);
        else targets.clear();
        return targets;
    }
}
