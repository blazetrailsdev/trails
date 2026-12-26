import { InertiaRails } from "@blazetrails/inertia";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { ApplicationController } from "./application-controller.js";

export class CourseSerializer {
  toInertia() {
    return { title: InertiaRails.always(() => "Ruby") };
  }

  inertiaPropSources() {
    return { title: [import.meta.filename, 5] };
  }
}

export class CoursesSerializer {
  toInertia() {
    return { count: 1, course: new CourseSerializer() };
  }

  inertiaPropSources() {
    return { count: [import.meta.filename, 10], course: [import.meta.filename, 10] };
  }
}

export class BrokenSerializer {
  toInertia() {
    return { count: 1 };
  }

  inertiaPropSources() {
    throw new RuntimeError("broken sources");
  }
}

export class NestedUserSerializer {
  name: string;
  passwordDigest = "private password digest";

  constructor(name: string) {
    this.name = name;
  }

  toInertia() {
    return { name: this.name };
  }
}

export class RaisingSerializer {
  toInertia() {
    throw new RuntimeError("unrequested serializer");
  }
}

export class LateFailure {
  asJson() {
    throw new RuntimeError("late serialization");
  }
}

export class InertiaSerializerTestController extends ApplicationController {
  static readonly CourseSerializer = CourseSerializer;
  static readonly CoursesSerializer = CoursesSerializer;
  static readonly NestedUserSerializer = NestedUserSerializer;

  async show(): Promise<void> {
    await this.render({ inertia: "Courses/Index", props: new CoursesSerializer() });
  }

  async broken(): Promise<void> {
    await this.render({ inertia: "Courses/Index", props: new BrokenSerializer() });
  }

  async lazy(): Promise<void> {
    await this.render({
      inertia: "Courses/Index",
      props: { course: () => new CourseSerializer() },
    });
  }

  async nested(): Promise<void> {
    const name = this.params.fetch("viewer", "Ada") as string;
    let evaluations = 0;
    const user = () => new NestedUserSerializer(name);
    await this.render({
      inertia: "TestComponent",
      props: {
        direct: { user: user() },
        always: InertiaRails.always(() => ({ user: user(), users: [user()] })),
        once: InertiaRails.once(() => [{ user: user(), evaluations: (evaluations += 1) }]),
        merged: InertiaRails.merge(() => [{ user: user() }]),
        deferred: InertiaRails.defer(() => ({ users: [user()] })),
        optional: InertiaRails.optional(() => ({ user: user() })),
        filtered: InertiaRails.defer(() => ({ user: user(), ignored: new RaisingSerializer() })),
        rescuable: InertiaRails.defer({ rescue: true }, () => ({ user: new RaisingSerializer() })),
        late_hash: InertiaRails.defer({ rescue: true }, () => ({
          user: user(),
          lazy: new LateFailure(),
        })),
        late_array: InertiaRails.defer({ rescue: true }, () => [user(), new LateFailure()]),
      },
    });
  }
}
