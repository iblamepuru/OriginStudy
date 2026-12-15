package in.originstudy.focus;

import java.util.*;

public class FocusTest {
    private static Set<String> set(String... ids){return new HashSet<>(Arrays.asList(ids));}
    public static void main(String[] args){
        Set<String> apps=set("video","game","docs","dialer","home","settings","focus");
        Set<String> essential=set("home","dialer","settings","focus");
        assert FocusRules.blocked(apps,essential,"allow",set("docs")).equals(set("video","game"));
        assert FocusRules.blocked(apps,essential,"block",set("dialer","home","settings","game","focus")).equals(set("game"));
        assert FocusRules.blocked(apps,essential,"allow",set("gone")).isEmpty();
        assert FocusRules.blocked(apps,essential,"off",set("video")).isEmpty();
        long end=FocusRules.deadline(5000,1000,false,180);
        assert end==10804000;
        assert FocusRules.running(7,7,5000,end,end-1);
        assert !FocusRules.running(7,7,5000,end,end);
        assert !FocusRules.running(7,8,5000,end,7000);
        assert !FocusRules.running(7,7,0,end,7000);
        assert FocusRules.deadline(5000,1000,true,25)==43204000;
        assert FocusRules.deadline(5000,60000,false,1)==0;
        assert FocusRules.deadline(5000,0,false,721)==0;
        System.out.println("Focus policy tests passed");
    }
}
