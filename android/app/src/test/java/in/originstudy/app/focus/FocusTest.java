package in.originstudy.app.focus;

import org.junit.Test;
import static org.junit.Assert.assertTrue;

import java.util.*;

public class FocusTest {
    private static Set<String> set(String... ids){return new HashSet<>(Arrays.asList(ids));}
    @Test public void listsExcludeEssentialApps(){
        Set<String> apps=set("video","game","docs","dialer","home","settings","focus");
        Set<String> essential=set("home","dialer","settings","focus");
        assertTrue(FocusRules.blocked(apps,essential,"allow",set("docs")).equals(set("video","game")));
        assertTrue(FocusRules.blocked(apps,essential,"block",set("dialer","home","settings","game","focus")).equals(set("game")));
        assertTrue(FocusRules.blocked(apps,essential,"allow",set("gone")).isEmpty());
        assertTrue(FocusRules.blocked(apps,essential,"off",set("video")).isEmpty());
    }

    @Test public void pauseExpiryAndReboot(){
        long end=FocusRules.deadline(5000,1000,false,180);
        assertTrue(end==10804000);
        assertTrue(FocusRules.running(7,7,5000,end,end-1));
        assertTrue(!FocusRules.running(7,7,5000,end,end));
        assertTrue(!FocusRules.running(7,8,5000,end,7000));
        assertTrue(!FocusRules.running(7,7,0,end,7000));
        assertTrue(FocusRules.deadline(5000,1000,true,25)==43204000);
        assertTrue(FocusRules.deadline(5000,60000,false,1)==0);
        assertTrue(FocusRules.deadline(5000,0,false,721)==0);
        System.out.println("Focus policy tests passed");
    }
}
