package `in`.originstudy.app

import org.junit.Assert.*
import org.junit.Test

class ServerPolicyTest {
    @Test fun onlyLocalHttpOrHttps() {
        assertEquals("https://api.example.org",ServerPolicy.origin("https://api.example.org/"))
        for (host in listOf("localhost","10.0.2.2","127.0.0.1"))
            assertEquals("http://$host:3000",ServerPolicy.origin("http://$host:3000"))
        for (url in listOf("http://remote.example","file:///private","http://localhost.evil",
            "https://name@remote.example","http://localhost:70000","https://host/api","https://host?q=a"))
            assertNull(ServerPolicy.origin(url))
    }
    @Test fun localRouteIsBoundToTheSelectedServer() {
        val host = "http://10.0.2.2:3000"
        assertTrue(ServerPolicy.permitted("$host/api/learners/1",host,"PATCH"))
        assertTrue(ServerPolicy.permitted("http://localhost:3000/health",host,"GET"))
        assertFalse(ServerPolicy.permitted("http://localhost:3000/api/learners",host,"GET"))
        assertFalse(ServerPolicy.permitted("$host/api/../metrics",host,"GET"))
        assertFalse(ServerPolicy.permitted("$host/health",host,"DELETE"))
        assertFalse(ServerPolicy.permitted("$host/API",host,"GET"))
    }
}
