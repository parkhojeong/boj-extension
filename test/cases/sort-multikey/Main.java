import java.io.*;
import java.util.*;

public class Main {
    static class Person implements Comparable<Person> {
        String name;
        int age, score;

        Person(String name, int age, int score) {
            this.name = name;
            this.age = age;
            this.score = score;
        }

        @Override
        public int compareTo(Person o) {
            if (score != o.score) return o.score - score;
            if (age != o.age) return age - o.age;
            return name.compareTo(o.name);
        }
    }

    public static void main(String[] args) throws IOException {
        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));
        int n = Integer.parseInt(br.readLine());
        Person[] people = new Person[n];
        for (int i = 0; i < n; i++) {
            StringTokenizer st = new StringTokenizer(br.readLine());
            people[i] = new Person(st.nextToken(), Integer.parseInt(st.nextToken()), Integer.parseInt(st.nextToken()));
        }
        Arrays.sort(people);
        StringBuilder sb = new StringBuilder();
        for (Person p : people) sb.append(p.name).append(' ').append(p.score).append('\n');
        System.out.print(sb);
    }
}
