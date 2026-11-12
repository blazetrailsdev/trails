import { Base } from "@blazetrails/activerecord";

class AppRec extends Base {
  static {
    this.primaryAbstractClass();
    this.recordTimestamps = false;
  }
}
class Usr extends AppRec {
  static {
    this.hasMany("psts");
  }
}
class Pst extends AppRec {
  static {
    this.belongsTo("usr");
  }
}
class Lk extends AppRec {
  static {
    this.primaryKey = ["usr_id", "pst_id"];
    this.belongsTo("usr");
    this.belongsTo("pst");
  }
}
console.log(`[pk] usr=${Usr.name} pst=${Pst.name} lk=${Lk.name}`);
console.log(`[pk] lk primaryKey=${JSON.stringify(Lk.primaryKey)}`);
console.log(`[pk] pst primaryKey=${JSON.stringify(Pst.primaryKey)}`);
